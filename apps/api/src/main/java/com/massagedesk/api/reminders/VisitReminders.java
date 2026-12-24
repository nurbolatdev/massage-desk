package com.massagedesk.api.reminders;

import com.massagedesk.api.messaging.OutboundMessage;
import com.massagedesk.api.messaging.OutboundMessages;
import com.massagedesk.api.messaging.OutboundMessages.Author;
import com.massagedesk.api.messaging.OutsideWindowException;
import com.massagedesk.api.reminders.VisitReminderStore.Due;
import com.massagedesk.api.settings.Settings;
import com.massagedesk.api.settings.SettingsService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Reminds the client about a visit with an approved WhatsApp template, on the day before and on the day
 * of the visit, at the local time of the master with a {@link #CATCH_UP} window.
 *
 * <p>An appointment booked or moved later than {@link #SETTLED_FOR} before the reminder time is not
 * reminded. Each reminder is claimed right before sending (at most once, also across instances and
 * restarts); a failed send is not retried and ends the pass. Nothing is claimed while the template
 * name is empty, sending is not configured or the bot is off.
 * Not transactional: sending must happen outside a database transaction.
 */
@Component
class VisitReminders {

    static final Duration CATCH_UP = Duration.ofHours(2);
    static final Duration SETTLED_FOR = Duration.ofHours(3);

    private static final String NAMELESS = "уважаемый клиент";
    private static final Pattern WHITESPACE = Pattern.compile("(?U)\\s+");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");
    private static final Logger log = LoggerFactory.getLogger(VisitReminders.class);

    enum Outcome {
        SENT,
        NO_CONVERSATION,
        FAILED
    }

    private final VisitReminderStore store;
    private final SettingsService settings;
    private final OutboundMessages outbound;
    private final ReminderProperties properties;
    private final Clock clock;

    VisitReminders(
            VisitReminderStore store,
            SettingsService settings,
            OutboundMessages outbound,
            ReminderProperties properties,
            Clock clock) {
        this.store = Objects.requireNonNull(store, "store");
        this.settings = Objects.requireNonNull(settings, "settings");
        this.outbound = Objects.requireNonNull(outbound, "outbound");
        this.properties = Objects.requireNonNull(properties, "properties");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    @Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.MINUTES)
    public void tick() {
        for (ReminderKind kind : ReminderKind.values()) {
            try {
                sendDue(kind, clock.instant());
            } catch (RuntimeException e) {
                log.warn("visit reminders {} failed: {}", kind, e.getClass().getName());
            }
        }
    }

    /** Sends the reminders of one kind that are due at {@code now}. */
    List<Outcome> sendDue(ReminderKind kind, Instant now) {
        Objects.requireNonNull(kind, "kind");
        Objects.requireNonNull(now, "now");
        ReminderProperties.Reminder reminder = properties.of(kind);
        if (!reminder.enabled() || !outbound.enabled()) {
            return List.of();
        }
        Settings current = settings.current();
        if (!current.isBotEnabled()) {
            return List.of();
        }
        ZoneId zone = current.getTimeZone();
        LocalDate today = LocalDate.ofInstant(now, zone);
        Instant dueAt = today.atTime(reminder.time()).atZone(zone).toInstant();
        if (now.isBefore(dueAt) || !now.isBefore(dueAt.plus(CATCH_UP))) {
            return List.of();
        }
        LocalDate visitDay = today.plusDays(kind.daysAhead());
        Instant from = visitDay.atStartOfDay(zone).toInstant();
        Instant to = visitDay.plusDays(1).atStartOfDay(zone).toInstant();

        List<Outcome> outcomes = new ArrayList<>();
        Optional<Due> next = store.claimNext(kind, from, to, dueAt.minus(SETTLED_FOR), now);
        while (next.isPresent()) {
            Outcome outcome = send(kind, next.get(), reminder.template(), zone);
            outcomes.add(outcome);
            if (outcome == Outcome.FAILED) {
                // a short WhatsApp outage must not use up all the remaining reminders at once
                break;
            }
            next = store.claimNext(kind, from, to, dueAt.minus(SETTLED_FOR), now);
        }
        return outcomes;
    }

    private Outcome send(ReminderKind kind, Due due, String template, ZoneId zone) {
        Outcome outcome;
        try {
            outbound.sendToClient(due.clientId(), Author.BOT, message(due, template, zone));
            outcome = Outcome.SENT;
            log.info("visit reminder {}: {}, appointment {}", outcome, kind, due.appointmentId());
        } catch (OutsideWindowException e) {
            // a template is not limited by the window, so the client has no conversation
            outcome = Outcome.NO_CONVERSATION;
            log.info("visit reminder {}: {}, appointment {}", outcome, kind, due.appointmentId());
        } catch (RuntimeException e) {
            outcome = Outcome.FAILED;
            log.warn("visit reminder {}: {}, appointment {}, {}",
                    outcome, kind, due.appointmentId(), e.getClass().getName());
        }
        try {
            store.finish(due.appointmentId(), kind, due.start(), outcome.name().toLowerCase(Locale.ROOT));
        } catch (RuntimeException e) {
            log.warn("visit reminder outcome not stored: {}, appointment {}, {}",
                    kind, due.appointmentId(), e.getClass().getName());
        }
        return outcome;
    }

    private OutboundMessage message(Due due, String template, ZoneId zone) {
        String name = oneLine(due.clientName());
        return new OutboundMessage.Template(template, properties.language(), List.of(
                name.isEmpty() ? NAMELESS : name,
                oneLine(due.serviceName()),
                TIME.format(due.start().atZone(zone))));
    }

    /** WhatsApp refuses line breaks, tabs and runs of spaces in template parameters. */
    private static String oneLine(@Nullable String value) {
        return value == null ? "" : WHITESPACE.matcher(value).replaceAll(" ").strip();
    }
}
