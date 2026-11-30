package com.massagedesk.api.push;

import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.massagedesk.api.TestcontainersConfiguration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class DailySummaryStoreTests {

    private static final LocalDate DAY_1 = LocalDate.of(2026, 11, 3);
    private static final LocalDate DAY_2 = LocalDate.of(2026, 11, 4);

    @Autowired
    private DailySummaryStore store;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    @AfterEach
    void cleanUp() {
        jdbc.update("delete from daily_summaries where day in (?, ?)", DAY_1, DAY_2);
    }

    @Test
    void firstClaimInsertsRowAndSecondClaimReturnsFalseKeepingFirstSentAt() {
        Instant first = Instant.parse("2026-11-03T03:00:00Z");
        Instant second = Instant.parse("2026-11-03T03:01:00Z");

        assertThat(store.claim(DAY_1, first)).isTrue();
        assertThat(sentAtOf(DAY_1)).isEqualTo(first);

        assertThat(store.claim(DAY_1, second)).isFalse();
        assertThat(sentAtOf(DAY_1)).isEqualTo(first);
    }

    @Test
    void claimingAnotherDayReturnsTrue() {
        Instant first = Instant.parse("2026-11-03T03:00:00Z");
        Instant second = Instant.parse("2026-11-04T03:00:00Z");

        assertThat(store.claim(DAY_1, first)).isTrue();
        assertThat(store.claim(DAY_2, second)).isTrue();
        assertThat(sentAtOf(DAY_1)).isEqualTo(first);
        assertThat(sentAtOf(DAY_2)).isEqualTo(second);
    }

    @Test
    void twoThreadsClaimingSameDayAtOnceHaveExactlyOneWinner() throws Exception {
        Instant sentAt = Instant.parse("2026-11-03T03:00:00Z");
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);

        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            CompletableFuture<Boolean> first = CompletableFuture.supplyAsync(
                    () -> awaitAndClaim(ready, start, DAY_1, sentAt),
                    pool);
            CompletableFuture<Boolean> second = CompletableFuture.supplyAsync(
                    () -> awaitAndClaim(ready, start, DAY_1, sentAt),
                    pool);

            assertThat(ready.await(5, SECONDS)).isTrue();
            start.countDown();

            List<Boolean> outcomes = List.of(first.get(5, SECONDS), second.get(5, SECONDS));
            assertThat(outcomes).containsExactlyInAnyOrder(true, false);
        }
        assertThat(sentAtOf(DAY_1)).isEqualTo(sentAt);
    }

    @Test
    void nullArgumentsThrowNullPointerException() {
        assertThatThrownBy(() -> store.claim(null, Instant.EPOCH))
                .isInstanceOf(NullPointerException.class);
        assertThatThrownBy(() -> store.claim(DAY_1, null))
                .isInstanceOf(NullPointerException.class);
    }

    private boolean awaitAndClaim(CountDownLatch ready, CountDownLatch start, LocalDate day, Instant sentAt) {
        ready.countDown();
        try {
            if (!start.await(5, SECONDS)) {
                throw new IllegalStateException("timed out waiting for start gate");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
        return store.claim(day, sentAt);
    }

    private Instant sentAtOf(LocalDate day) {
        OffsetDateTime value = jdbc.queryForObject(
                "select sent_at from daily_summaries where day = ?",
                OffsetDateTime.class,
                day);
        return value == null ? null : value.toInstant();
    }
}
