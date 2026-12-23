package com.massagedesk.api.bot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.bot.ClientNoticeStore.Due;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Events are dated far in the past, so the claimed window never holds rows of other tests. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ClientNoticeStoreTests {

    private static final Instant SETTLED = Instant.parse("2001-05-01T12:00:00Z");
    private static final Instant OLDEST = SETTLED.minus(Duration.ofHours(1));
    private static final Instant NOW = SETTLED.plus(Duration.ofMinutes(1));
    private static final Instant EARLIER = SETTLED.minus(Duration.ofMinutes(5));

    @Autowired
    private ClientNoticeStore store;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private PlatformTransactionManager transactions;

    private final List<UUID> events = new ArrayList<>();

    @AfterEach
    void deleteEvents() {
        events.forEach(id -> jdbc.update("delete from events where id = ?", id));
    }

    @Test
    void claimsAnEventOnce() {
        UUID appointment = UUID.randomUUID();
        UUID event = event(appointment, "appointment_created", "master", "{\"notify_client\": true}", EARLIER);

        assertThat(claim()).containsExactly(new Due(appointment, event, true, true, null, false));
        assertThat(claim()).isEmpty();
        assertThat(jdbc.queryForObject("select claimed_at = ? from client_notices where event_id = ?",
                Boolean.class, NOW.atOffset(ZoneOffset.UTC), event)).isTrue();
        assertThat(outcome(event)).isNull();
    }

    @ParameterizedTest
    @CsvSource({
            "appointment_created, bot",
            "appointment_created, client",
            "appointment_created, system",
            "appointment_cancelled, master",
            "appointment_no_show, admin"})
    void ignoresOtherActorsAndTypes(String type, String actor) {
        event(UUID.randomUUID(), type, actor, "{\"notify_client\": true}", EARLIER);

        assertThat(claim()).isEmpty();
    }

    @Test
    void takesAnEventAtTheSettledTimeButNotAfterIt() {
        UUID appointment = UUID.randomUUID();
        UUID atSettled = event(appointment, "appointment_created", "admin", "{}", SETTLED);
        event(UUID.randomUUID(), "appointment_created", "admin", "{}", SETTLED.plusMillis(1));

        assertThat(claim()).containsExactly(new Due(appointment, atSettled, true, false, null, false));
    }

    @Test
    void ignoresAnEventAtTheOldestTime() {
        event(UUID.randomUUID(), "appointment_created", "master", "{}", OLDEST);

        assertThat(claim()).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({
            "appointment_rescheduled, master",
            "appointment_cancelled, master",
            "appointment_cancelled, client"})
    void aYoungerEventHoldsTheAppointmentBack(String type, String actor) {
        UUID appointment = UUID.randomUUID();
        event(appointment, "appointment_created", "master", "{\"notify_client\": true}", EARLIER);
        event(appointment, type, actor, "{}", SETTLED.plusSeconds(1));

        assertThat(claim()).isEmpty();
    }

    @Test
    void joinsTheEventsOfAnAppointmentAndTakesTheLatestDecision() {
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        UUID moveOfSecond = event(second, "appointment_rescheduled", "admin", "{\"notify_client\": true}",
                EARLIER.plusSeconds(1));
        event(first, "appointment_created", "master", "{\"notify_client\": true}", EARLIER);
        UUID moveOfFirst = event(first, "appointment_rescheduled", "master", "{\"notify_client\": false}",
                EARLIER.plusSeconds(2));

        assertThat(claim()).containsExactly(
                new Due(first, moveOfFirst, true, false, null, false),
                new Due(second, moveOfSecond, false, true, null, false));
    }

    @Test
    void aMissingDecisionMeansDoNotNotify() {
        UUID appointment = UUID.randomUUID();
        event(appointment, "appointment_created", "master", "{\"notify_client\": true}", EARLIER);
        UUID move = event(appointment, "appointment_rescheduled", "master", "{}", EARLIER.plusSeconds(1));

        assertThat(claim()).containsExactly(new Due(appointment, move, true, false, null, false));
    }

    @Test
    void takesThePreviousTimeOfTheEarliestMoveAndIgnoresAnEarlierClientMove() {
        UUID appointment = UUID.randomUUID();
        event(appointment, "appointment_rescheduled", "bot", "{}", EARLIER);
        event(appointment, "appointment_rescheduled", "master",
                "{\"previous_start\": \"2001-05-02T05:00:00Z\"}", EARLIER.plusSeconds(1));
        UUID last = event(appointment, "appointment_rescheduled", "admin",
                "{\"previous_start\": \"2001-05-02T08:00:00Z\"}", EARLIER.plusSeconds(2));

        assertThat(claim()).containsExactly(
                new Due(appointment, last, false, false, Instant.parse("2001-05-02T05:00:00Z"), false));
    }

    @Test
    void onlyOneOfTwoParallelClaimsWins() throws Exception {
        UUID appointment = UUID.randomUUID();
        UUID event = event(appointment, "appointment_created", "master", "{}", EARLIER);

        CompletableFuture<List<Due>> other = new TransactionTemplate(transactions).execute(status -> {
            assertThat(claim()).containsExactly(new Due(appointment, event, true, false, null, false));
            CompletableFuture<List<Due>> waiting = CompletableFuture.supplyAsync(this::claim);
            assertThatThrownBy(() -> waiting.get(500, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
            return waiting;
        });

        assertThat(other.get(10, TimeUnit.SECONDS)).isEmpty();
    }

    @Test
    void finishStoresTheOutcomeAndRefusesAnUnknownOne() {
        UUID event = event(UUID.randomUUID(), "appointment_created", "master", "{}", EARLIER);
        claim();

        store.finish(event, "window_closed");

        assertThat(outcome(event)).isEqualTo("window_closed");
        assertThatThrownBy(() -> store.finish(event, "delivered"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(outcome(event)).isEqualTo("window_closed");
    }

    private List<Due> claim() {
        return store.claim(OLDEST, SETTLED, NOW);
    }

    private UUID event(UUID appointment, String type, String actor, String payload, Instant createdAt) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into events (id, type, entity_type, entity_id, actor, payload, created_at)
                values (?, ?, 'appointment', ?, ?, ?::jsonb, ?)""",
                id, type, appointment, actor, payload, createdAt.atOffset(ZoneOffset.UTC));
        events.add(id);
        return id;
    }

    private String outcome(UUID eventId) {
        return jdbc.queryForObject("select outcome from client_notices where event_id = ?", String.class, eventId);
    }
}
