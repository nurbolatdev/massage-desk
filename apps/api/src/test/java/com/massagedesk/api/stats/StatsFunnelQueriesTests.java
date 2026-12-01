package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.stats.StatsFunnelQueries.Funnel;
import java.time.Instant;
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
class StatsFunnelQueriesTests {

    /** Week 2019-08-12..18 in Asia/Tashkent: [2019-08-11T19:00Z, 2019-08-18T19:00Z). */
    private static final LocalDate WEEK = LocalDate.of(2019, 8, 14);
    private static final LocalDate EMPTY_WEEK = LocalDate.of(2019, 8, 28);

    @Autowired
    private StatsFunnelQueries queries;

    @Autowired
    private JdbcTemplate jdbc;

    private UUID service;
    private UUID f3;
    private UUID conv4;

    @BeforeEach
    void setUp() {
        jdbc.update("update settings set time_zone = 'Asia/Tashkent'");
        service = StatsFixture.insertService(jdbc, "Stats Funnel", 60, "1000.00");

        UUID f1 = StatsFixture.insertClient(jdbc, "+998900007141", "Stats Funnel 1");
        UUID f2 = StatsFixture.insertClient(jdbc, "+998900007142", "Stats Funnel 2");
        f3 = StatsFixture.insertClient(jdbc, "+998900007143", "Stats Funnel 3");
        UUID f4 = StatsFixture.insertClient(jdbc, "+998900007144", "Stats Funnel 4");
        UUID f5 = StatsFixture.insertClient(jdbc, "+998900007145", "Stats Funnel 5");
        UUID f6 = StatsFixture.insertClient(jdbc, "+998900007146", "Stats Funnel 6");

        UUID conv1 = StatsFixture.insertConversation(jdbc, f1);
        UUID conv2 = StatsFixture.insertConversation(jdbc, f2);
        UUID conv3 = StatsFixture.insertConversation(jdbc, f3);
        conv4 = StatsFixture.insertConversation(jdbc, f4);
        UUID conv5 = StatsFixture.insertConversation(jdbc, f5);
        UUID conv6 = StatsFixture.insertConversation(jdbc, f6);

        // f1: wrote, booked, came
        StatsFixture.insertMessage(jdbc, conv1, "in", "client", "2019-08-12T05:00:00Z");
        StatsFixture.insertMessage(jdbc, conv1, "out", "bot", "2019-08-12T05:01:00Z");
        StatsFixture.insertAppointment(
                jdbc, f1, service, "bot", "2019-08-13T05:00:00Z", "2019-08-13T06:00:00Z",
                "done", "2019-08-12T05:02:00Z");

        // f2: wrote, booked, no_show (not came)
        StatsFixture.insertMessage(jdbc, conv2, "in", "client", "2019-08-13T05:00:00Z");
        StatsFixture.insertAppointment(
                jdbc, f2, service, "bot", "2019-08-14T07:00:00Z", "2019-08-14T08:00:00Z",
                "no_show", "2019-08-13T05:05:00Z");

        // f3: wrote only (manual booking created before first message; bot booking cancelled)
        StatsFixture.insertMessage(jdbc, conv3, "in", "client", "2019-08-14T05:00:00Z");
        StatsFixture.insertAppointment(
                jdbc, f3, service, "manual", "2019-08-15T07:00:00Z", "2019-08-15T08:00:00Z",
                "done", "2019-08-14T04:00:00Z");
        StatsFixture.insertAppointment(
                jdbc, f3, service, "bot", "2019-08-15T09:00:00Z", "2019-08-15T10:00:00Z",
                "cancelled", "2019-08-14T06:00:00Z");

        // f4: wrote, handed to master, booking created exactly at range end (excluded)
        StatsFixture.insertMessage(jdbc, conv4, "in", "client", "2019-08-15T05:00:00Z");
        StatsFixture.insertMessage(jdbc, conv4, "out", "master", "2019-08-15T05:10:00Z");
        StatsFixture.insertAppointment(
                jdbc, f4, service, "bot", "2019-08-20T05:00:00Z", "2019-08-20T06:00:00Z",
                "done", "2019-08-18T19:00:00Z");

        // f5: wrote in previous week only; handed to master and booked in current week
        StatsFixture.insertMessage(jdbc, conv5, "in", "client", "2019-08-10T05:00:00Z");
        StatsFixture.insertMessage(jdbc, conv5, "out", "master", "2019-08-12T07:00:00Z");
        StatsFixture.insertAppointment(
                jdbc, f5, service, "manual", "2019-08-21T05:00:00Z", "2019-08-21T06:00:00Z",
                "done", "2019-08-12T06:00:00Z");

        // f6: two inbound messages and two confirmed bookings — counted once each
        StatsFixture.insertMessage(jdbc, conv6, "in", "client", "2019-08-16T05:00:00Z");
        StatsFixture.insertMessage(jdbc, conv6, "in", "client", "2019-08-16T06:00:00Z");
        StatsFixture.insertAppointment(
                jdbc, f6, service, "bot", "2019-08-17T05:00:00Z", "2019-08-17T06:00:00Z",
                "confirmed", "2019-08-16T05:30:00Z");
        StatsFixture.insertAppointment(
                jdbc, f6, service, "bot", "2019-08-17T07:00:00Z", "2019-08-17T08:00:00Z",
                "confirmed", "2019-08-16T07:00:00Z");
    }

    @Test
    void funnelCountsWeekStagesAndHandedToMaster() {
        StatsRange range = StatsPeriod.WEEK.range(WEEK, StatsFixture.ZONE);

        assertThat(queries.funnel(range, FixedClockConfiguration.NOW))
                .isEqualTo(new Funnel(5, 3, 2, 2));
    }

    @Test
    void funnelCountsConfirmedBookingAsVisitOnlyOnceItHasEnded() {
        StatsRange range = StatsPeriod.WEEK.range(WEEK, StatsFixture.ZONE);

        assertThat(queries.funnel(range, Instant.parse("2019-08-17T05:30:00Z")))
                .isEqualTo(new Funnel(5, 3, 1, 2));
        assertThat(queries.funnel(range, Instant.parse("2019-08-17T06:00:00Z")))
                .isEqualTo(new Funnel(5, 3, 2, 2));
    }

    @Test
    void funnelCountsPreviousWeekWithoutBookingsCreatedLater() {
        StatsRange range = StatsPeriod.WEEK.previous(WEEK, StatsFixture.ZONE);

        assertThat(queries.funnel(range, FixedClockConfiguration.NOW))
                .isEqualTo(new Funnel(1, 0, 0, 0));
    }

    @Test
    void funnelReturnsZerosForEmptyWeek() {
        StatsRange range = StatsPeriod.WEEK.range(EMPTY_WEEK, StatsFixture.ZONE);

        assertThat(queries.funnel(range, FixedClockConfiguration.NOW))
                .isEqualTo(new Funnel(0, 0, 0, 0));
    }

    @Test
    void funnelDeduplicatesMasterMessagesAndIncludesManualBookingAtFirstMessageTime() {
        StatsFixture.insertMessage(jdbc, conv4, "out", "master", "2019-08-15T05:20:00Z");
        StatsFixture.insertAppointment(
                jdbc, f3, service, "manual", "2019-08-15T11:00:00Z", "2019-08-15T12:00:00Z",
                "done", "2019-08-14T05:00:00Z");
        StatsRange range = StatsPeriod.WEEK.range(WEEK, StatsFixture.ZONE);

        assertThat(queries.funnel(range, FixedClockConfiguration.NOW))
                .isEqualTo(new Funnel(5, 4, 3, 2));
    }
}
