package com.massagedesk.api.stats;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Shared SQL fixtures for statistics tests in isolated dates (March 2019 and January 2031) and helpers for
 * conversation statistics (June and August 2019).
 */
final class StatsFixture {

    static final LocalDate WEEK = LocalDate.of(2019, 3, 13);
    static final LocalDate FUTURE_WEEK = LocalDate.of(2031, 1, 8);
    static final LocalDate EMPTY_WEEK = LocalDate.of(2031, 1, 15);
    static final ZoneId ZONE = ZoneId.of("Asia/Tashkent");
    /** Week 2019-04-08..14 in Asia/Tashkent: starts at 2019-04-07T19:00Z. */
    static final LocalDate EDGE_WEEK = LocalDate.of(2019, 4, 10);
    /** A confirmed booking 09:00Z-10:00Z ends exactly now; one 12:00Z-13:00Z has not started yet. */
    static final Instant EDGE_NOW_AT_END = Instant.parse("2019-04-10T10:00:00Z");
    /** Now inside the confirmed booking 12:00Z-13:00Z. */
    static final Instant EDGE_NOW_IN_PROGRESS = Instant.parse("2019-04-10T12:30:00Z");
    /** Now exactly when the confirmed booking 12:00Z-13:00Z ends. */
    static final Instant EDGE_NOW_AFTER = Instant.parse("2019-04-10T13:00:00Z");
    /** Week 2019-05-06..12 in Asia/Tashkent. */
    static final LocalDate ORDER_WEEK = LocalDate.of(2019, 5, 8);

    record Ids(UUID serviceA, UUID serviceB, UUID client1, UUID client2, UUID client3) {
    }

    record OrderIds(UUID one, UUID two, UUID alpha, UUID zeta, UUID twinX, UUID twinY) {
    }

    private StatsFixture() {
    }

    /**
     * Boundary cases in the week {@link #EDGE_WEEK} (does not touch the main fixture). One service, 5000.00:
     * a client with only cancelled bookings (one of them manual), a client whose earlier bookings are cancelled
     * and no-show, a booking starting exactly at the week start, a client with a visit ending exactly at the week
     * start, a confirmed booking ending at 10:00Z and a confirmed booking 12:00Z-13:00Z.
     */
    static void insertEdges(JdbcTemplate jdbc) {
        UUID service = insertService(jdbc, "Stats Edge", 60, "5000.00");
        UUID e1 = insertClient(jdbc, "+998900007111", "Stats Edge 1");
        UUID e2 = insertClient(jdbc, "+998900007112", "Stats Edge 2");
        UUID e3 = insertClient(jdbc, "+998900007113", "Stats Edge 3");
        UUID e4 = insertClient(jdbc, "+998900007114", "Stats Edge 4");
        UUID e5 = insertClient(jdbc, "+998900007115", "Stats Edge 5");
        UUID e6 = insertClient(jdbc, "+998900007116", "Stats Edge 6");

        // e1: only cancelled bookings in the week, one bot and one manual
        insertAppointment(jdbc, e1, service, "bot", "2019-04-09T05:00:00Z", "2019-04-09T06:00:00Z", "cancelled");
        insertAppointment(jdbc, e1, service, "manual", "2019-04-12T05:00:00Z", "2019-04-12T06:00:00Z", "cancelled");
        // e2: earlier cancelled and no-show bookings (not visits), one done booking in the week
        insertAppointment(jdbc, e2, service, "bot", "2019-04-02T05:00:00Z", "2019-04-02T06:00:00Z", "cancelled");
        insertAppointment(jdbc, e2, service, "bot", "2019-04-03T05:00:00Z", "2019-04-03T06:00:00Z", "no_show");
        insertAppointment(jdbc, e2, service, "bot", "2019-04-09T07:00:00Z", "2019-04-09T08:00:00Z", "done");
        // e3: starts exactly at the week start (local Mon 00:00), its only booking
        insertAppointment(jdbc, e3, service, "manual", "2019-04-07T19:00:00Z", "2019-04-07T20:00:00Z", "done");
        // e4: visit that ends exactly at the week start, one more in the week
        insertAppointment(jdbc, e4, service, "bot", "2019-04-07T18:00:00Z", "2019-04-07T19:00:00Z", "done");
        insertAppointment(jdbc, e4, service, "bot", "2019-04-11T05:00:00Z", "2019-04-11T06:00:00Z", "done");
        // e5: confirmed, not over before 13:00Z
        insertAppointment(jdbc, e5, service, "bot", "2019-04-10T12:00:00Z", "2019-04-10T13:00:00Z", "confirmed");
        // e6: confirmed, ends exactly at 10:00Z
        insertAppointment(jdbc, e6, service, "bot", "2019-04-10T09:00:00Z", "2019-04-10T10:00:00Z", "confirmed");
    }

    /**
     * Services for ordering checks in the week {@link #ORDER_WEEK}: equal revenue with different counts, equal
     * revenue and count with different names, and two services with the same name, revenue and count.
     */
    static OrderIds insertOrdering(JdbcTemplate jdbc) {
        UUID one = insertService(jdbc, "Stats Order One", 60, "1000.00");
        UUID two = insertService(jdbc, "Stats Order Two", 60, "2000.00");
        UUID zeta = insertService(jdbc, "Stats Order Zeta", 60, "500.00");
        UUID alpha = insertService(jdbc, "Stats Order Alpha", 60, "500.00");
        UUID twinX = insertService(jdbc, "Stats Order Twin", 60, "300.00");
        UUID twinY = insertService(jdbc, "Stats Order Twin", 60, "300.00");
        UUID client = insertClient(jdbc, "+998900007121", "Stats Order Client");

        insertAppointment(jdbc, client, one, "bot", "2019-05-07T01:00:00Z", "2019-05-07T02:00:00Z", "done");
        insertAppointment(jdbc, client, one, "bot", "2019-05-07T03:00:00Z", "2019-05-07T04:00:00Z", "done");
        insertAppointment(jdbc, client, two, "bot", "2019-05-07T05:00:00Z", "2019-05-07T06:00:00Z", "done");
        insertAppointment(jdbc, client, zeta, "bot", "2019-05-07T07:00:00Z", "2019-05-07T08:00:00Z", "done");
        insertAppointment(jdbc, client, alpha, "bot", "2019-05-07T09:00:00Z", "2019-05-07T10:00:00Z", "done");
        insertAppointment(jdbc, client, twinX, "bot", "2019-05-07T11:00:00Z", "2019-05-07T12:00:00Z", "done");
        insertAppointment(jdbc, client, twinY, "bot", "2019-05-07T13:00:00Z", "2019-05-07T14:00:00Z", "done");

        return new OrderIds(one, two, alpha, zeta, twinX, twinY);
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

    /**
     * Activity rows for {@link #WEEK} and its previous week (call after {@link #insert}):
     * <ul>
     *   <li>{@code client1}: {@code in 2019-03-05T04:00:00Z}, {@code out bot 04:01:30Z} (previous
     *       week, 90 s); {@code in 2019-03-12T04:00:00Z}, {@code out bot 04:00:45Z} (45 s); done bot
     *       booking of {@code serviceA} {@code 2019-03-15T05:00Z-06:30Z} (local Fri 10:00) created at
     *       {@code 2019-03-12T04:01:00Z};</li>
     *   <li>{@code client2}: {@code in 2019-03-13T04:00:00Z}, {@code out master 04:02:00Z}
     *       (120 s).</li>
     * </ul>
     */
    static void insertActivity(JdbcTemplate jdbc, Ids ids) {
        UUID conv1 = insertConversation(jdbc, ids.client1());
        insertMessage(jdbc, conv1, "in", "client", "2019-03-05T04:00:00Z");
        insertMessage(jdbc, conv1, "out", "bot", "2019-03-05T04:01:30Z");
        insertMessage(jdbc, conv1, "in", "client", "2019-03-12T04:00:00Z");
        insertMessage(jdbc, conv1, "out", "bot", "2019-03-12T04:00:45Z");
        insertAppointment(
                jdbc,
                ids.client1(),
                ids.serviceA(),
                "bot",
                "2019-03-15T05:00:00Z",
                "2019-03-15T06:30:00Z",
                "done",
                "2019-03-12T04:01:00Z");

        UUID conv2 = insertConversation(jdbc, ids.client2());
        insertMessage(jdbc, conv2, "in", "client", "2019-03-13T04:00:00Z");
        insertMessage(jdbc, conv2, "out", "master", "2019-03-13T04:02:00Z");
    }

    static UUID insertService(JdbcTemplate jdbc, String name, int durationMin, String price) {
        return jdbc.queryForObject(
                "insert into services (name, duration_min, price) values (?, ?, ?) returning id",
                UUID.class,
                name,
                durationMin,
                new BigDecimal(price));
    }

    static UUID insertClient(JdbcTemplate jdbc, String phone, String name) {
        return jdbc.queryForObject(
                "insert into clients (phone, name) values (?, ?) returning id",
                UUID.class,
                phone,
                name);
    }

    static void insertAppointment(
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

    static void insertAppointment(
            JdbcTemplate jdbc,
            UUID clientId,
            UUID serviceId,
            String source,
            String start,
            String end,
            String status,
            String createdAt) {
        jdbc.update(
                """
                insert into appointments (client_id, service_id, period, status, source, created_at)
                values (?, ?, tstzrange(cast(? as timestamptz), cast(? as timestamptz)), ?, ?, cast(? as timestamptz))
                """,
                clientId,
                serviceId,
                start,
                end,
                status,
                source,
                createdAt);
    }

    static UUID insertConversation(JdbcTemplate jdbc, UUID clientId) {
        return jdbc.queryForObject(
                "insert into conversations (client_id) values (?) returning id",
                UUID.class,
                clientId);
    }

    static void insertMessage(
            JdbcTemplate jdbc, UUID conversationId, String direction, String author, String at) {
        jdbc.update(
                """
                insert into messages (conversation_id, direction, author, body, created_at)
                values (?, ?, ?, 'stats', cast(? as timestamptz))
                """,
                conversationId,
                direction,
                author,
                at);
    }
}
