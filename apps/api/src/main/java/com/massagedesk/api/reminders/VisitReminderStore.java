package com.massagedesk.api.reminders;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Records the visit reminders. A reminder is claimed before sending, so only the caller that gets it
 * may send; atomic across instances.
 */
@Repository
class VisitReminderStore {

    /** A claimed reminder: the appointment and what the message needs. */
    record Due(
            UUID appointmentId,
            UUID clientId,
            @Nullable String clientName,
            String serviceName,
            Instant start) {

        /** Leaves the client's name out, so it never reaches a log. */
        @Override
        public String toString() {
            return "Due[appointmentId=" + appointmentId + ", clientId=" + clientId
                    + ", serviceName=" + serviceName + ", start=" + start + "]";
        }
    }

    private final JdbcClient jdbc;

    VisitReminderStore(JdbcClient jdbc) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    }

    /**
     * Claims the earliest confirmed appointment that starts in {@code [from, to)} and after {@code now},
     * was neither created nor moved after {@code changedBefore} and has no reminder of this kind for its
     * current time. Empty when there is none, or when a parallel caller has just taken it.
     */
    Optional<Due> claimNext(ReminderKind kind, Instant from, Instant to, Instant changedBefore, Instant now) {
        Objects.requireNonNull(kind, "kind");
        Objects.requireNonNull(from, "from");
        Objects.requireNonNull(to, "to");
        Objects.requireNonNull(changedBefore, "changedBefore");
        Objects.requireNonNull(now, "now");
        return jdbc.sql("""
                with next as (
                    select a.id, a.client_id, c.name as client_name, s.name as service_name,
                           lower(a.period) as start_at
                    from appointments a
                    join clients c on c.id = a.client_id
                    join services s on s.id = a.service_id
                    where a.status = 'confirmed'
                      and lower(a.period) >= :from and lower(a.period) < :to
                      and lower(a.period) > :now
                      and not exists (
                          select 1 from events e
                          where e.entity_type = 'appointment'
                            and e.entity_id = a.id
                            and e.type in ('appointment_created', 'appointment_rescheduled')
                            and e.created_at > :changedBefore)
                      and not exists (
                          select 1 from visit_reminders r
                          where r.appointment_id = a.id
                            and r.kind = :kind
                            and r.start_at = lower(a.period))
                    order by lower(a.period), a.id
                    limit 1
                ), claimed as (
                    insert into visit_reminders (appointment_id, kind, start_at, claimed_at)
                    select id, :kind, start_at, :now from next
                    on conflict (appointment_id, kind, start_at) do nothing
                    returning appointment_id
                )
                select next.id, next.client_id, next.client_name, next.service_name, next.start_at
                from next join claimed on claimed.appointment_id = next.id""")
                .param("kind", kind.column())
                .param("from", utc(from))
                .param("to", utc(to))
                .param("changedBefore", utc(changedBefore))
                .param("now", utc(now))
                .query((row, index) -> new Due(
                        row.getObject("id", UUID.class),
                        row.getObject("client_id", UUID.class),
                        row.getString("client_name"),
                        row.getString("service_name"),
                        row.getObject("start_at", OffsetDateTime.class).toInstant()))
                .optional();
    }

    /** Stores what happened to the claimed reminder. */
    void finish(UUID appointmentId, ReminderKind kind, Instant start, String outcome) {
        Objects.requireNonNull(appointmentId, "appointmentId");
        Objects.requireNonNull(kind, "kind");
        Objects.requireNonNull(start, "start");
        Objects.requireNonNull(outcome, "outcome");
        jdbc.sql("""
                update visit_reminders set outcome = :outcome
                where appointment_id = :appointmentId and kind = :kind and start_at = :start""")
                .param("outcome", outcome)
                .param("appointmentId", appointmentId)
                .param("kind", kind.column())
                .param("start", utc(start))
                .update();
    }

    private static OffsetDateTime utc(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }
}
