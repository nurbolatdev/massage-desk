package com.massagedesk.api.bot;

import com.massagedesk.api.booking.AppointmentService;
import com.massagedesk.api.booking.AppointmentService.AppointmentView;
import com.massagedesk.api.booking.AppointmentStatus;
import com.massagedesk.api.bot.ClientNoticeStore.Due;
import com.massagedesk.api.messaging.OutboundMessage;
import com.massagedesk.api.messaging.OutboundMessages;
import com.massagedesk.api.messaging.OutboundMessages.Author;
import com.massagedesk.api.messaging.OutsideWindowException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Tells the client about a booking or a move made by staff, when staff asked for it.
 *
 * <p>An appointment is handled once none of its events is younger than {@link #SETTLE}, so a quick
 * undo sends nothing and several moves give one message. Nothing is sent when staff moves left the
 * time as it was, or the client has moved the appointment since. Events older than {@link #MAX_AGE}
 * are never sent. Events are claimed before sending (at most once); a failed send is not retried.
 * Not transactional: sending must happen outside a database transaction.
 */
@Component
class ClientNotices {

    static final Duration SETTLE = Duration.ofMinutes(1);
    static final Duration MAX_AGE = Duration.ofHours(1);

    private static final Logger log = LoggerFactory.getLogger(ClientNotices.class);

    enum Outcome {
        SENT,
        OFF,
        SKIPPED,
        WINDOW_CLOSED,
        FAILED
    }

    private final ClientNoticeStore store;
    private final AppointmentService appointments;
    private final OutboundMessages outbound;
    private final Clock clock;

    ClientNotices(
            ClientNoticeStore store,
            AppointmentService appointments,
            OutboundMessages outbound,
            Clock clock) {
        this.store = Objects.requireNonNull(store, "store");
        this.appointments = Objects.requireNonNull(appointments, "appointments");
        this.outbound = Objects.requireNonNull(outbound, "outbound");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    @Scheduled(fixedDelay = 30, initialDelay = 30, timeUnit = TimeUnit.SECONDS)
    public void tick() {
        try {
            sendDue(clock.instant());
        } catch (RuntimeException e) {
            log.warn("client notices failed: {}", e.getClass().getName());
        }
    }

    /** Handles the settled staff events; does nothing while sending is not configured. */
    List<Outcome> sendDue(Instant now) {
        Objects.requireNonNull(now, "now");
        if (!outbound.enabled()) {
            return List.of();
        }
        return store.claim(now.minus(MAX_AGE), now.minus(SETTLE), now).stream()
                .map(due -> handle(due, now))
                .toList();
    }

    private Outcome handle(Due due, Instant now) {
        Outcome outcome;
        try {
            outcome = notifyClient(due, now);
            log.info("client notice {}: appointment {}", outcome, due.appointmentId());
        } catch (OutsideWindowException e) {
            outcome = Outcome.WINDOW_CLOSED;
            log.info("client notice {}: appointment {}", outcome, due.appointmentId());
        } catch (RuntimeException e) {
            outcome = Outcome.FAILED;
            log.warn("client notice {}: appointment {}, {}", outcome, due.appointmentId(), e.getClass().getName());
        }
        try {
            store.finish(due.lastEventId(), outcome.name().toLowerCase(Locale.ROOT));
        } catch (RuntimeException e) {
            log.warn("client notice outcome not stored: appointment {}, {}",
                    due.appointmentId(), e.getClass().getName());
        }
        return outcome;
    }

    private Outcome notifyClient(Due due, Instant now) {
        if (!due.notifyClient()) {
            return Outcome.OFF;
        }
        if (due.movedByClient()) {
            return Outcome.SKIPPED;
        }
        AppointmentView appointment = appointments.byId(due.appointmentId()).appointment();
        Instant start = appointment.period().start();
        if (appointment.status() != AppointmentStatus.CONFIRMED || !start.isAfter(now)) {
            return Outcome.SKIPPED;
        }
        if (!due.booked() && start.equals(due.previousStart())) {
            return Outcome.SKIPPED;
        }
        OutboundMessage message = due.booked()
                ? BotReplies.bookedByMaster(start, appointment.zone())
                : BotReplies.movedByMaster(start, appointment.zone());
        outbound.sendToClient(appointment.clientId(), Author.BOT, message);
        return Outcome.SENT;
    }
}
