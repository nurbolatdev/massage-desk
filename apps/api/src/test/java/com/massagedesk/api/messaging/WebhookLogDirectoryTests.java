package com.massagedesk.api.messaging;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class WebhookLogDirectoryTests {

    private static final OffsetDateTime BASE = OffsetDateTime.of(2030, 1, 1, 9, 0, 0, 0, ZoneOffset.UTC);

    @Autowired
    private WebhookLogDirectory directory;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void clearWebhookLogs() {
        jdbc.update("delete from webhook_logs");
    }

    @Test
    void pagesNewestFirst() {
        UUID oldest = insert("processed", null, BASE);
        UUID newest = insert("processed", null, BASE.plusMinutes(2));
        UUID middle = insert("processed", null, BASE.plusMinutes(1));

        assertThat(ids(directory.page(null, null, 10))).containsExactly(newest, middle, oldest);
    }

    @Test
    void cursorNeitherRepeatsNorSkipsRowsOfTheSameInstant() {
        List<UUID> inserted = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            inserted.add(insert("processed", null, BASE));
        }

        List<UUID> first = ids(directory.page(null, null, 2));
        List<UUID> second = ids(directory.page(null, first.getLast(), 2));

        List<UUID> both = new ArrayList<>(first);
        both.addAll(second);
        assertThat(both).containsExactlyInAnyOrderElementsOf(inserted);
    }

    @Test
    void unknownCursorGivesAnEmptyPage() {
        insert("processed", null, BASE);

        assertThat(directory.page(null, UUID.randomUUID(), 10)).isEmpty();
    }

    @Test
    void filtersByStatusTogetherWithCursorAndLimit() {
        UUID oldest = insert("rejected", null, BASE);
        UUID middle = insert("rejected", null, BASE.plusMinutes(1));
        UUID processed = insert("processed", null, BASE.plusMinutes(2));
        UUID newest = insert("rejected", null, BASE.plusMinutes(3));

        assertThat(ids(directory.page("rejected", null, 10))).containsExactly(newest, middle, oldest);
        assertThat(ids(directory.page("rejected", newest, 1))).containsExactly(middle);
        assertThat(ids(directory.page(null, null, 10))).containsExactly(newest, processed, middle, oldest);
    }

    @Test
    void namesTheKindOfADelivery() {
        assertKind(value("\"messages\":[{\"type\":\"text\"}]"), "message", "text");
        assertKind(value("\"statuses\":[{\"status\":\"delivered\"}]"), "status", "delivered");
        assertKind(value("\"statuses\":[{\"status\":\"read\"}],\"messages\":[{\"type\":\"text\"}]"),
                "message", "text");
        assertKind(value("\"messages\":[{\"type\":\"interactive\"},{\"type\":\"text\"}]"),
                "message", "interactive");
        assertKind("{\"entry\":[]}", "other", null);
        assertKind("{\"entry\":\"x\"}", "other", null);
        assertKind(null, "unknown", null);
    }

    @Test
    void hidesATypeThatIsNotAShortCode() {
        assertKind(value("\"messages\":[{\"type\":{\"from\":\"998900000991\"}}]"), "message", null);
        assertKind(value("\"messages\":[{\"type\":\"" + "a".repeat(33) + "\"}]"), "message", null);
    }

    @Test
    void measuresTheProcessingTime() {
        assertThat(durationOf(BASE.plusNanos(412_000_000))).isEqualTo(412L);
        assertThat(durationOf(BASE.minusSeconds(1))).isZero();
        assertThat(durationOf(null)).isNull();
    }

    private void assertKind(@Nullable String payload, String kind, @Nullable String detail) {
        jdbc.update("delete from webhook_logs");
        insert("processed", payload, BASE);

        WebhookLogDirectory.Row row = directory.page(null, null, 1).getFirst();

        assertThat(row.kind()).isEqualTo(kind);
        assertThat(row.detail()).isEqualTo(detail);
    }

    private @Nullable Long durationOf(@Nullable OffsetDateTime processedAt) {
        jdbc.update("delete from webhook_logs");
        UUID id = insert("processed", null, BASE);
        jdbc.update("update webhook_logs set processed_at = ? where id = ?", processedAt, id);
        return directory.page(null, null, 1).getFirst().durationMs();
    }

    private UUID insert(String status, @Nullable String payload, OffsetDateTime createdAt) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into webhook_logs (id, signature_valid, status, payload, created_at)
                values (?, true, ?, cast(? as jsonb), ?)""",
                id, status, payload, createdAt);
        return id;
    }

    private static String value(String fields) {
        return "{\"entry\":[{\"changes\":[{\"value\":{" + fields + "}}]}]}";
    }

    private static List<UUID> ids(List<WebhookLogDirectory.Row> rows) {
        return rows.stream().map(WebhookLogDirectory.Row::id).toList();
    }
}
