package com.massagedesk.api.push;

import com.massagedesk.api.booking.AppointmentService;
import com.massagedesk.api.events.DomainEventRecorded;
import com.massagedesk.api.events.DomainEventType;
import com.massagedesk.api.events.EventActor;
import java.util.EnumSet;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Queues a push notification to the master's devices after a booking change made by the WhatsApp
 * bot or a client is committed.
 *
 * <p>Notifies only for {@link DomainEventType#APPOINTMENT_CREATED},
 * {@link DomainEventType#APPOINTMENT_CANCELLED} and {@link DomainEventType#APPOINTMENT_RESCHEDULED}
 * recorded by {@link EventActor#BOT} or {@link EventActor#CLIENT} with a non-null appointment id.
 * Staff actions ({@link EventActor#MASTER}, {@link EventActor#ADMIN}), system jobs
 * ({@link EventActor#SYSTEM}), {@link DomainEventType#APPOINTMENT_NO_SHOW}, other domain events and
 * rolled-back transactions never notify.
 *
 * <p>Runs strictly in {@link TransactionPhase#AFTER_COMMIT} and hands the database read and HTTP
 * delivery to {@link PushQueue}, so the booking transaction and the bot reply never wait for or
 * fail because of a push notification.
 */
@Component
class AppointmentNotifications {

    private static final Logger log = LoggerFactory.getLogger(AppointmentNotifications.class);

    private static final Set<DomainEventType> NOTIFYING_TYPES = EnumSet.of(
            DomainEventType.APPOINTMENT_CREATED,
            DomainEventType.APPOINTMENT_CANCELLED,
            DomainEventType.APPOINTMENT_RESCHEDULED);

    private static final Set<EventActor> NOTIFYING_ACTORS = EnumSet.of(
            EventActor.BOT,
            EventActor.CLIENT);

    private final AppointmentService appointments;
    private final PushSender sender;
    private final PushQueue queue;

    AppointmentNotifications(
            AppointmentService appointments,
            PushSender sender,
            PushQueue queue) {
        this.appointments = Objects.requireNonNull(appointments, "appointments");
        this.sender = Objects.requireNonNull(sender, "sender");
        this.queue = Objects.requireNonNull(queue, "queue");
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void on(DomainEventRecorded event) {
        try {
            if (event == null) {
                return;
            }
            DomainEventType type = event.type();
            UUID id = event.entityId();
            if (id == null
                    || !NOTIFYING_TYPES.contains(type)
                    || !NOTIFYING_ACTORS.contains(event.actor())
                    || !sender.enabled()) {
                return;
            }
            queue.submit(() -> sender.sendToAllDevices(
                    AppointmentPushTexts.message(type, appointments.byId(id))));
        } catch (RuntimeException e) {
            log.warn("push notification not queued: {}", e.getClass().getName());
        }
    }
}
