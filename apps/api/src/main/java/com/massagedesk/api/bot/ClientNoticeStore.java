package com.massagedesk.api.bot;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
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
     * {@code lastEventId} and {@code notifyClient} come from the latest one.
     */
    record Due(UUID appointmentId, UUID lastEventId, boolean booked, boolean notifyClient) {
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
                                  order by due.created_at desc, due.id desc))[1] as notify_client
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
                        row.getBoolean("notify_client")))
                .list();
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
