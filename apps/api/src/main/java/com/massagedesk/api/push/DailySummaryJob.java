package com.massagedesk.api.push;

import com.massagedesk.api.booking.AppointmentService;
import com.massagedesk.api.booking.AppointmentService.AppointmentListView;
import com.massagedesk.api.booking.AppointmentStatus;
import com.massagedesk.api.settings.SettingsService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Sends the morning summary push once per local day of the master, at {@code app.summary.time}
 * with a 2-hour catch-up window.
 *
 * <p>The day is claimed in the database before sending (at most once, also across instances and
 * restarts). Today's summary is counted by code from confirmed appointments that start that local
 * day and delivered on a best-effort basis via {@link PushQueue} after the claim transaction
 * commits.
 */
@Component
class DailySummaryJob {

    static final Duration CATCH_UP = Duration.ofHours(2);

    private static final Logger log = LoggerFactory.getLogger(DailySummaryJob.class);

    private final SettingsService settings;
    private final AppointmentService appointments;
    private final DailySummaryStore store;
    private final PushSender sender;
    private final PushQueue queue;
    private final DailySummaryProperties properties;
    private final Clock clock;
    private final TransactionTemplate transactionTemplate;

    DailySummaryJob(
            SettingsService settings,
            AppointmentService appointments,
            DailySummaryStore store,
            PushSender sender,
            PushQueue queue,
            DailySummaryProperties properties,
            Clock clock,
            PlatformTransactionManager transactionManager) {
        this.settings = Objects.requireNonNull(settings, "settings");
        this.appointments = Objects.requireNonNull(appointments, "appointments");
        this.store = Objects.requireNonNull(store, "store");
        this.sender = Objects.requireNonNull(sender, "sender");
        this.queue = Objects.requireNonNull(queue, "queue");
        this.properties = Objects.requireNonNull(properties, "properties");
        this.clock = Objects.requireNonNull(clock, "clock");
        this.transactionTemplate =
                new TransactionTemplate(
                        Objects.requireNonNull(transactionManager, "transactionManager"));
    }

    @Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.MINUTES)
    public void tick() {
        try {
            sendIfDue(clock.instant());
        } catch (RuntimeException e) {
            log.warn("daily summary failed: {}", e.getClass().getName());
        }
    }

    Outcome sendIfDue(Instant now) {
        Objects.requireNonNull(now, "now");
        if (!properties.enabled() || !sender.enabled()) {
            return Outcome.DISABLED;
        }
        ZoneId zone = settings.current().getTimeZone();
        LocalDate day = LocalDate.ofInstant(now, zone);
        Instant from = day.atTime(properties.time()).atZone(zone).toInstant();
        if (now.isBefore(from) || !now.isBefore(from.plus(CATCH_UP))) {
            return Outcome.NOT_DUE;
        }
        ClaimResult result =
                transactionTemplate.execute(
                        status -> {
                            if (!store.claim(day, now)) {
                                return new ClaimResult(false, 0, Optional.empty());
                            }
                            Instant dayStart = day.atStartOfDay(zone).toInstant();
                            List<AppointmentListView> list =
                                    appointments.between(day, day).stream()
                                            .filter(
                                                    view ->
                                                            view.appointment().status()
                                                                            == AppointmentStatus
                                                                                    .CONFIRMED
                                                                    && !view.appointment()
                                                                            .period()
                                                                            .start()
                                                                            .isBefore(dayStart))
                                            .toList();
                            return new ClaimResult(
                                    true, list.size(), DailySummaryTexts.message(list));
                        });
        if (result == null || !result.claimed()) {
            return Outcome.ALREADY_HANDLED;
        }
        if (result.message().isEmpty()) {
            log.info("daily summary skipped: no appointments");
            return Outcome.NO_APPOINTMENTS;
        }
        PushMessage msg = result.message().get();
        queue.submit(() -> sender.sendToAllDevices(msg));
        log.info("daily summary queued: {} appointments", result.count());
        return Outcome.SENT;
    }

    enum Outcome {
        DISABLED,
        NOT_DUE,
        ALREADY_HANDLED,
        NO_APPOINTMENTS,
        SENT
    }

    private record ClaimResult(boolean claimed, int count, Optional<PushMessage> message) {}
}
