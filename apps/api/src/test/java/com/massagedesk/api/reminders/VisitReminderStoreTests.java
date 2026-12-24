package com.massagedesk.api.reminders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.reminders.VisitReminderStore.Due;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Appointments are dated far in the past, so the claimed window never holds rows of other tests. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class VisitReminderStoreTests {

    private static final Instant FROM = Instant.parse("2001-07-10T00:00:00Z");
    private static final Instant TO = Instant.parse("2001-07-11T00:00:00Z");
    private static final Instant NOW = Instant.parse("2001-07-09T13:00:00Z");
    private static final Instant CHANGED_BEFORE = Instant.parse("2001-07-09T10:00:00Z");
    private static final Instant MORNING = Instant.parse("2001-07-10T05:00:00Z");
    private static final Instant NOON = Instant.parse("2001-07-10T08:00:00Z");

    @Autowired
    private VisitReminderStore store;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private PlatformTransactionManager transactions;

    private final UUID client = UUID.randomUUID();
    private final UUID service = UUID.randomUUID();
    private final List<UUID> appointments = new ArrayList<>();
    private final List<UUID> events = new ArrayList<>();

    @BeforeEach
    void insertClientAndService() {
        jdbc.update("insert into clients (id, phone, name) values (?, '+998900001301', 'Aziza')", client);
        jdbc.update("insert into services (id, name, duration_min, price, active) values (?, 'Back', 30, 100, false)",
                service);
    }

    @AfterEach
    void deleteRows() {
        events.forEach(id -> jdbc.update("delete from events where id = ?", id));
        appointments.forEach(id -> jdbc.update("delete from appointments where id = ?", id));
        jdbc.update("delete from services where id = ?", service);
        jdbc.update("delete from clients where id = ?", client);
    }

    @Test
    void claimsOneAppointmentAtATimeEarliestFirst() {
        UUID later = appointment(NOON, "confirmed");
        UUID earlier = appointment(MORNING, "confirmed");

        assertThat(claim()).contains(new Due(earlier, client, "Aziza", "Back", MORNING));
        assertThat(claim()).contains(new Due(later, client, "Aziza", "Back", NOON));
        assertThat(claim()).isEmpty();
        assertThat(jdbc.queryForObject("select claimed_at = ? from visit_reminders where appointment_id = ?",
                Boolean.class, NOW.atOffset(ZoneOffset.UTC), earlier)).isTrue();
        assertThat(outcome(earlier)).isNull();
    }

    @Test
    void returnsAMissingClientNameAsNullAndKeepsTheNameOutOfToString() {
        appointment(MORNING, "confirmed");
        assertThat(claim().orElseThrow().toString()).contains("Back").doesNotContain("Aziza");

        jdbc.update("update clients set name = null where id = ?", client);
        appointment(NOON, "confirmed");

        assertThat(claim().orElseThrow().clientName()).isNull();
    }

    @Test
    void includesTheStartOfTheRangeButNotItsEnd() {
        UUID atFrom = appointment(FROM, "confirmed");
        appointment(TO, "confirmed");

        assertThat(claim()).map(Due::appointmentId).contains(atFrom);
        assertThat(claim()).isEmpty();
    }

    @Test
    void skipsAVisitThatStartsExactlyNow() {
        appointment(MORNING, "confirmed");

        assertThat(store.claimNext(ReminderKind.SAME_DAY, FROM, TO, CHANGED_BEFORE, MORNING)).isEmpty();
        assertThat(store.claimNext(ReminderKind.SAME_DAY, FROM, TO, CHANGED_BEFORE, MORNING.minusMillis(1)))
                .isPresent();
    }

    @ParameterizedTest
    @ValueSource(strings = {"cancelled", "no_show", "done"})
    void takesOnlyConfirmedAppointments(String status) {
        appointment(MORNING, status);

        assertThat(claim()).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"appointment_created", "appointment_rescheduled"})
    void skipsAnAppointmentChangedAfterTheLimit(String type) {
        UUID atLimit = appointment(MORNING, "confirmed");
        event(atLimit, type, CHANGED_BEFORE);
        UUID afterLimit = appointment(NOON, "confirmed");
        event(afterLimit, type, CHANGED_BEFORE.plusMillis(1));

        assertThat(claim()).map(Due::appointmentId).contains(atLimit);
        assertThat(claim()).isEmpty();
    }

    @Test
    void aLaterCancellationEventDoesNotCount() {
        UUID appointment = appointment(MORNING, "confirmed");
        event(appointment, "appointment_cancelled", CHANGED_BEFORE.plusSeconds(1));

        assertThat(claim()).map(Due::appointmentId).contains(appointment);
    }

    @Test
    void theKindsAreClaimedIndependently() {
        UUID appointment = appointment(MORNING, "confirmed");

        assertThat(claim(ReminderKind.DAY_BEFORE)).map(Due::appointmentId).contains(appointment);
        assertThat(claim(ReminderKind.SAME_DAY)).map(Due::appointmentId).contains(appointment);
        assertThat(claim(ReminderKind.DAY_BEFORE)).isEmpty();
        assertThat(claim(ReminderKind.SAME_DAY)).isEmpty();
    }

    @Test
    void claimsAgainAfterTheTimeChanged() {
        UUID appointment = appointment(MORNING, "confirmed");
        claim();

        jdbc.update("update appointments set period = tstzrange(?, ?) where id = ?",
                NOON.atOffset(ZoneOffset.UTC), NOON.plus(Duration.ofMinutes(30)).atOffset(ZoneOffset.UTC),
                appointment);

        assertThat(claim()).contains(new Due(appointment, client, "Aziza", "Back", NOON));
    }

    @Test
    void onlyOneOfTwoParallelClaimsWins() throws Exception {
        appointment(MORNING, "confirmed");

        CompletableFuture<Optional<Due>> other = new TransactionTemplate(transactions).execute(status -> {
            assertThat(claim()).isPresent();
            CompletableFuture<Optional<Due>> waiting = CompletableFuture.supplyAsync(this::claim);
            assertThatThrownBy(() -> waiting.get(500, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
            return waiting;
        });

        assertThat(other.get(10, TimeUnit.SECONDS)).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({"sent", "no_conversation", "failed"})
    void finishStoresTheOutcome(String outcome) {
        UUID appointment = appointment(MORNING, "confirmed");
        claim();

        store.finish(appointment, ReminderKind.DAY_BEFORE, MORNING, outcome);

        assertThat(outcome(appointment)).isEqualTo(outcome);
    }

    @Test
    void theDatabaseRefusesAnUnknownOutcome() {
        UUID appointment = appointment(MORNING, "confirmed");
        claim();

        assertThatThrownBy(() -> store.finish(appointment, ReminderKind.DAY_BEFORE, MORNING, "delivered"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(outcome(appointment)).isNull();
    }

    @Test
    void deletingAnAppointmentDeletesItsReminders() {
        UUID appointment = appointment(MORNING, "confirmed");
        claim();

        jdbc.update("delete from appointments where id = ?", appointment);

        assertThat(jdbc.queryForObject("select count(*) from visit_reminders where appointment_id = ?",
                Integer.class, appointment)).isZero();
    }

    private Optional<Due> claim() {
        return claim(ReminderKind.DAY_BEFORE);
    }

    private Optional<Due> claim(ReminderKind kind) {
        return store.claimNext(kind, FROM, TO, CHANGED_BEFORE, NOW);
    }

    private UUID appointment(Instant start, String status) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into appointments (id, client_id, service_id, period, status)
                values (?, ?, ?, tstzrange(?, ?), ?)""",
                id, client, service, start.atOffset(ZoneOffset.UTC),
                start.plus(Duration.ofMinutes(30)).atOffset(ZoneOffset.UTC), status);
        appointments.add(id);
        return id;
    }

    private void event(UUID appointment, String type, Instant createdAt) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into events (id, type, entity_type, entity_id, actor, created_at)
                values (?, ?, 'appointment', ?, 'master', ?)""",
                id, type, appointment, createdAt.atOffset(ZoneOffset.UTC));
        events.add(id);
    }

    private String outcome(UUID appointment) {
        return jdbc.queryForObject("select outcome from visit_reminders where appointment_id = ?",
                String.class, appointment);
    }
}
