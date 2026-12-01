package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class StatsResponseTimeQueriesTests {

    @Autowired
    private StatsResponseTimeQueries queries;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc.update("update settings set time_zone = 'Asia/Tashkent'");

        // All timestamps are UTC; Asia/Tashkent = UTC+5.
        // Week 2019-06-10..16 = [2019-06-09T19:00Z, 2019-06-16T19:00Z).
        UUID r1 = conversation("+998900007131", "Stats Response 1");
        StatsFixture.insertMessage(jdbc, r1, "in", "client", "2019-06-11T05:00:00Z");
        StatsFixture.insertMessage(jdbc, r1, "in", "client", "2019-06-11T05:00:30Z");
        StatsFixture.insertMessage(jdbc, r1, "out", "bot", "2019-06-11T05:01:00Z");
        StatsFixture.insertMessage(jdbc, r1, "in", "client", "2019-06-11T06:00:00Z");
        StatsFixture.insertMessage(jdbc, r1, "out", "bot", "2019-06-11T06:00:20Z");

        UUID r2 = conversation("+998900007132", "Stats Response 2");
        StatsFixture.insertMessage(jdbc, r2, "in", "client", "2019-06-12T05:00:00Z");
        StatsFixture.insertMessage(jdbc, r2, "out", "master", "2019-06-12T05:05:00Z");
        StatsFixture.insertMessage(jdbc, r2, "out", "bot", "2019-06-12T05:06:00Z");

        UUID r3 = conversation("+998900007133", "Stats Response 3");
        StatsFixture.insertMessage(jdbc, r3, "in", "client", "2019-06-13T05:00:00Z");

        UUID r4 = conversation("+998900007134", "Stats Response 4");
        StatsFixture.insertMessage(jdbc, r4, "in", "client", "2019-06-09T18:59:00Z");
        StatsFixture.insertMessage(jdbc, r4, "in", "client", "2019-06-09T19:00:30Z");
        StatsFixture.insertMessage(jdbc, r4, "out", "bot", "2019-06-09T19:01:00Z");

        UUID r5 = conversation("+998900007135", "Stats Response 5");
        StatsFixture.insertMessage(jdbc, r5, "in", "client", "2019-06-16T18:59:00Z");
        StatsFixture.insertMessage(jdbc, r5, "out", "bot", "2019-06-16T19:00:40Z");

        UUID r6 = conversation("+998900007136", "Stats Response 6");
        StatsFixture.insertMessage(jdbc, r6, "in", "client", "2019-06-18T05:00:00Z");
        StatsFixture.insertMessage(jdbc, r6, "out", "bot", "2019-06-18T05:00:10Z");
        StatsFixture.insertMessage(jdbc, r6, "in", "client", "2019-06-18T06:00:00Z");
        StatsFixture.insertMessage(jdbc, r6, "out", "bot", "2019-06-18T06:00:11Z");

        UUID r7 = conversation("+998900007137", "Stats Response 7");
        StatsFixture.insertMessage(jdbc, r7, "in", "client", "2019-07-02T05:00:00Z");
    }

    @Test
    void medianFirstResponseComputesMedianAcrossAnsweredTurnsAndSkipsContinuations() {
        StatsRange range = StatsPeriod.WEEK.range(LocalDate.of(2019, 6, 12), StatsFixture.ZONE);

        // Turns: 20s (r1), 60s (r1), 100s (r5), 300s (r2); r3 unanswered, r4 continues prior week's turn.
        assertThat(queries.medianFirstResponseSeconds(range)).isEqualTo(80L);
    }

    @Test
    void medianFirstResponseIncludesReplyArrivingAfterPeriodEnd() {
        StatsRange previous = StatsPeriod.WEEK.previous(LocalDate.of(2019, 6, 12), StatsFixture.ZONE);

        assertThat(queries.medianFirstResponseSeconds(previous)).isEqualTo(120L);
    }

    @Test
    void medianFirstResponseRoundsHalfSecondsUp() {
        StatsRange range = StatsPeriod.WEEK.range(LocalDate.of(2019, 6, 19), StatsFixture.ZONE);

        assertThat(queries.medianFirstResponseSeconds(range)).isEqualTo(11L);
    }

    @Test
    void medianFirstResponseReturnsNullWhenOnlyUnansweredTurnsExist() {
        StatsRange range = StatsPeriod.WEEK.range(LocalDate.of(2019, 7, 3), StatsFixture.ZONE);

        assertThat(queries.medianFirstResponseSeconds(range)).isNull();
    }

    @Test
    void medianFirstResponseReturnsNullWhenNoMessagesExist() {
        StatsRange range = StatsPeriod.WEEK.range(LocalDate.of(2019, 6, 26), StatsFixture.ZONE);

        assertThat(queries.medianFirstResponseSeconds(range)).isNull();
    }

    @Test
    void medianFirstResponseRequiresStrictlyLaterReplyAndRespectsRangeBounds() {
        UUID edge1 = conversation("+998900007138", "Stats Response Edge 1");
        // Exact start of week 2019-06-24..30: included; reply at the same instant is ignored.
        StatsFixture.insertMessage(jdbc, edge1, "in", "client", "2019-06-23T19:00:00Z");
        StatsFixture.insertMessage(jdbc, edge1, "out", "bot", "2019-06-23T19:00:00Z");
        StatsFixture.insertMessage(jdbc, edge1, "out", "bot", "2019-06-23T19:00:45Z");
        // Exact end of week 2019-06-24..30: excluded from this week, counted in the next week.
        StatsFixture.insertMessage(jdbc, edge1, "in", "client", "2019-06-30T19:00:00Z");
        StatsFixture.insertMessage(jdbc, edge1, "out", "bot", "2019-06-30T19:00:05Z");

        UUID edge2 = conversation("+998900007139", "Stats Response Edge 2");
        // Two inbound messages at the exact same instant are tie-broken by id and count as one turn.
        StatsFixture.insertMessage(jdbc, edge2, "in", "client", "2019-06-24T05:00:00Z");
        StatsFixture.insertMessage(jdbc, edge2, "in", "client", "2019-06-24T05:00:00Z");
        StatsFixture.insertMessage(jdbc, edge2, "out", "bot", "2019-06-24T05:00:15Z");

        StatsRange week = StatsPeriod.WEEK.range(LocalDate.of(2019, 6, 26), StatsFixture.ZONE);
        StatsRange nextWeek = StatsPeriod.WEEK.range(LocalDate.of(2019, 7, 3), StatsFixture.ZONE);

        assertThat(queries.medianFirstResponseSeconds(week)).isEqualTo(30L);
        assertThat(queries.medianFirstResponseSeconds(nextWeek)).isEqualTo(5L);
    }

    private UUID conversation(String phone, String name) {
        UUID clientId = StatsFixture.insertClient(jdbc, phone, name);
        return StatsFixture.insertConversation(jdbc, clientId);
    }
}
