package com.massagedesk.api.messaging;

import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class MessageDeliveryStoreTests {

    private static final String ID = "wamid.delivery-1";
    private static final Instant LATER = NOW.plusSeconds(60);

    @Autowired
    private MessageDeliveryStore store;

    @Autowired
    private JdbcTemplate jdbc;

    private record Stored(String status, @Nullable Integer errorCode, Instant updatedAt) {
    }

    private List<Stored> rows() {
        return jdbc.query(
                "select status, error_code, updated_at from message_deliveries where wa_message_id = ?",
                (rs, rowNum) -> new Stored(
                        rs.getString("status"),
                        rs.getObject("error_code", Integer.class),
                        rs.getObject("updated_at", OffsetDateTime.class).toInstant()),
                ID);
    }

    @Test
    void firstStatusOfAnUnknownMessageIsStored() {
        store.save(ID, "sent", null, NOW);

        assertThat(jdbc.queryForObject(
                "select count(*) from messages where wa_message_id = ?", Integer.class, ID)).isZero();
        assertThat(rows()).containsExactly(new Stored("sent", null, NOW));
    }

    @Test
    void strongerStatusesReplaceWeakerOnes() {
        store.save(ID, "sent", null, NOW);
        store.save(ID, "delivered", null, LATER);
        assertThat(rows()).containsExactly(new Stored("delivered", null, LATER));

        store.save(ID, "read", null, LATER.plusSeconds(1));
        assertThat(rows()).containsExactly(new Stored("read", null, LATER.plusSeconds(1)));
    }

    @Test
    void weakerStatusesArrivingLaterChangeNothing() {
        store.save(ID, "read", null, NOW);
        store.save(ID, "delivered", null, LATER);
        store.save(ID, "sent", null, LATER);

        assertThat(rows()).containsExactly(new Stored("read", null, NOW));
    }

    @Test
    void failedReplacesSentAndKeepsTheCode() {
        store.save(ID, "sent", null, NOW);
        store.save(ID, "failed", 131047, LATER);

        assertThat(rows()).containsExactly(new Stored("failed", 131047, LATER));
    }

    @Test
    void sentDoesNotReplaceFailed() {
        store.save(ID, "failed", 131047, NOW);
        store.save(ID, "sent", null, LATER);

        assertThat(rows()).containsExactly(new Stored("failed", 131047, NOW));
    }

    @Test
    void deliveredReplacesFailedAndClearsTheCode() {
        store.save(ID, "failed", 131047, NOW);
        store.save(ID, "delivered", null, LATER);

        assertThat(rows()).containsExactly(new Stored("delivered", null, LATER));
    }

    @Test
    void failedDoesNotReplaceDelivered() {
        store.save(ID, "delivered", null, NOW);
        store.save(ID, "failed", 131047, LATER);

        assertThat(rows()).containsExactly(new Stored("delivered", null, NOW));
    }

    @ParameterizedTest
    @CsvSource(value = {"sent,null", "failed,131047", "delivered,null", "read,null"}, nullValues = "null")
    void repeatedStatusKeepsTheFirstTimeAndCode(String status, @Nullable Integer code) {
        store.save(ID, status, code, NOW);
        store.save(ID, status, code == null ? null : code + 1, LATER);

        assertThat(rows()).containsExactly(new Stored(status, code, NOW));
    }

    @Test
    void failedWithoutACodeIsStored() {
        store.save(ID, "failed", null, NOW);

        assertThat(rows()).containsExactly(new Stored("failed", null, NOW));
    }
}
