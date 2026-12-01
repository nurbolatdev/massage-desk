package com.massagedesk.api.stats;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/** Shared SQL fixtures for statistics tests in isolated dates (March 2019 and January 2031). */
final class StatsFixture {

    static final LocalDate WEEK = LocalDate.of(2019, 3, 13);
    static final LocalDate FUTURE_WEEK = LocalDate.of(2031, 1, 8);
    static final LocalDate EMPTY_WEEK = LocalDate.of(2031, 1, 15);
    static final ZoneId ZONE = ZoneId.of("Asia/Tashkent");

    record Ids(UUID serviceA, UUID serviceB, UUID client1, UUID client2, UUID client3) {
    }

    private StatsFixture() {
    }

    static Ids insert(JdbcTemplate jdbc) {
        UUID serviceA = insertService(jdbc, "Stats Full", 90, "12000.00");
        UUID serviceB = insertService(jdbc, "Stats Back", 60, "8000.00");

        UUID c1 = insertClient(jdbc, "+998900007101", "Stats Client 1");
        UUID c2 = insertClient(jdbc, "+998900007102", "Stats Client 2");
        UUID c3 = insertClient(jdbc, "+998900007103", "Stats Client 3");

        // Local times below assume Asia/Tashkent (UTC+5).
        // 1. Local Mon 2019-03-11 00:30 (UTC Sun) — in WEEK
        insertAppointment(jdbc, c1, serviceA, "bot", "2019-03-10T19:30:00Z", "2019-03-10T21:00:00Z", "done");
        // 2. Local Tue 2019-03-12 10:00 — past confirmed counts as a visit
        insertAppointment(jdbc, c2, serviceB, "manual", "2019-03-12T05:00:00Z", "2019-03-12T06:00:00Z", "confirmed");
        // 3. Local Wed 2019-03-13 10:00 — no-show
        insertAppointment(jdbc, c3, serviceA, "bot", "2019-03-13T05:00:00Z", "2019-03-13T06:30:00Z", "no_show");
        // 4. Local Thu 2019-03-14 10:00 — cancelled, excluded from counts
        insertAppointment(jdbc, c1, serviceB, "bot", "2019-03-14T05:00:00Z", "2019-03-14T06:00:00Z", "cancelled");
        // 5. Local Sun 2019-03-17 21:00 — in WEEK
        insertAppointment(jdbc, c2, serviceA, "bot", "2019-03-17T16:00:00Z", "2019-03-17T17:30:00Z", "done");
        // 6. Local Mon 2019-03-18 00:00 — next week in Tashkent, Sun 20:00 in Europe/Berlin
        insertAppointment(jdbc, c3, serviceB, "bot", "2019-03-17T19:00:00Z", "2019-03-17T20:00:00Z", "confirmed");
        // 7. Previous week (Wed 2019-03-06)
        insertAppointment(jdbc, c1, serviceB, "manual", "2019-03-06T05:00:00Z", "2019-03-06T06:00:00Z", "done");
        // 8. Previous week (Sun 2019-03-10 23:00 local) — past confirmed counts as a visit
        insertAppointment(jdbc, c2, serviceB, "bot", "2019-03-10T18:00:00Z", "2019-03-10T19:00:00Z", "confirmed");
        // 9. Future week (Tue 2031-01-07) — upcoming confirmed is not a visit
        insertAppointment(jdbc, c1, serviceB, "bot", "2031-01-07T05:00:00Z", "2031-01-07T06:00:00Z", "confirmed");

        return new Ids(serviceA, serviceB, c1, c2, c3);
    }

    private static UUID insertService(JdbcTemplate jdbc, String name, int durationMin, String price) {
        return jdbc.queryForObject(
                "insert into services (name, duration_min, price) values (?, ?, ?) returning id",
                UUID.class,
                name,
                durationMin,
                new BigDecimal(price));
    }

    private static UUID insertClient(JdbcTemplate jdbc, String phone, String name) {
        return jdbc.queryForObject(
                "insert into clients (phone, name) values (?, ?) returning id",
                UUID.class,
                phone,
                name);
    }

    private static void insertAppointment(
            JdbcTemplate jdbc,
            UUID clientId,
            UUID serviceId,
            String source,
            String start,
            String end,
            String status) {
        jdbc.update(
                """
                insert into appointments (client_id, service_id, period, status, source)
                values (?, ?, tstzrange(cast(? as timestamptz), cast(? as timestamptz)), ?, ?)
                """,
                clientId,
                serviceId,
                start,
                end,
                status,
                source);
    }
}
