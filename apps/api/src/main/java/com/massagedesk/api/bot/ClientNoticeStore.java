package com.massagedesk.api.bot;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Records the staff bookings and moves handled by the notice job. Events are claimed before sending,
 * so only the caller that gets them may send; atomic across instances.
 */
@Repository
class ClientNoticeStore {

    /**
     * Claimed events of one appointment: {@code booked} if any of them created it,
     * {@code lastEventId} and {@code notifyClient} come from the latest one. {@code previousStart} is
     * the time before the earliest claimed move that follows the client's last move (null without such
     * a move); {@code movedByClient} means the
     * client moved the appointment, in the chat or through the bot, after the latest claimed event.
     */
    record Due(
            UUID appointmentId,
            UUID lastEventId,
            boolean booked,
            boolean notifyClient,
            @Nullable Instant previousStart,
            boolean movedByClient) {
    }

    private final JdbcClient jdbc;

    ClientNoticeStore(JdbcClient jdbc) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    }

    /**
     * Claims the staff events created after {@code oldest} and not after {@code settled}. An
     * appointment with any event younger than {@code settled} is left for later. One row per
     * appointment, oldest first.
     */
    List<Due> claim(Instant oldest, Instant settled, Instant now) {
        Objects.requireNonNull(oldest, "oldest");
        Objects.requireNonNull(settled, "settled");
        Objects.requireNonNull(now, "now");
        return jdbc.sql("""
                with due as (
                    select e.id, e.entity_id, e.type, e.payload, e.created_at
                    from events e
                    where e.entity_type = 'appointment'
                      and e.entity_id is not null
                      and e.type in ('appointment_created', 'appointment_rescheduled')
                      and e.actor in ('master', 'admin')
                      and e.created_at > :oldest and e.created_at <= :settled
                      and not exists (
                          select 1 from events younger
                          where younger.entity_type = 'appointment'
                            and younger.entity_id = e.entity_id
                            and younger.created_at > :settled)
                ), claimed as (
                    insert into client_notices (event_id, claimed_at)
                    select id, :now from due
                    on conflict (event_id) do nothing
                    returning event_id
                )
                select due.entity_id as appointment_id,
                       (array_agg(due.id order by due.created_at desc, due.id desc))[1] as last_event_id,
                       bool_or(due.type = 'appointment_created') as booked,
                       (array_agg(coalesce((due.payload ->> 'notify_client')::boolean, false)
                                  order by due.created_at desc, due.id desc))[1] as notify_client,
                       (array_agg(due.payload ->> 'previous_start' order by due.created_at, due.id)
                            filter (where due.type = 'appointment_rescheduled'
                                and not exists (
                                    select 1 from events later
                                    where later.entity_type = 'appointment'
                                      and later.entity_id = due.entity_id
                                      and later.type = 'appointment_rescheduled'
                                      and later.actor in ('bot', 'client')
                                      and later.created_at > due.created_at)))[1] as previous_start,
                       exists (
                           select 1 from events moved
                           where moved.entity_type = 'appointment'
                             and moved.entity_id = due.entity_id
                             and moved.type = 'appointment_rescheduled'
                             and moved.actor in ('bot', 'client')
                             and moved.created_at > max(due.created_at)) as moved_by_client
                from due join claimed on claimed.event_id = due.id
                group by due.entity_id
                order by min(due.created_at)""")
                .param("oldest", oldest.atOffset(ZoneOffset.UTC))
                .param("settled", settled.atOffset(ZoneOffset.UTC))
                .param("now", now.atOffset(ZoneOffset.UTC))
                .query((row, index) -> new Due(
                        row.getObject("appointment_id", UUID.class),
                        row.getObject("last_event_id", UUID.class),
                        row.getBoolean("booked"),
                        row.getBoolean("notify_client"),
                        instant(row.getString("previous_start")),
                        row.getBoolean("moved_by_client")))
                .list();
    }

    private static @Nullable Instant instant(@Nullable String value) {
        return value == null ? null : Instant.parse(value);
    }

    /** Stores what happened to the claimed notice. */
    void finish(UUID eventId, String outcome) {
        Objects.requireNonNull(eventId, "eventId");
        Objects.requireNonNull(outcome, "outcome");
        jdbc.sql("update client_notices set outcome = :outcome where event_id = :eventId")
                .param("outcome", outcome)
                .param("eventId", eventId)
                .update();
    }
}
