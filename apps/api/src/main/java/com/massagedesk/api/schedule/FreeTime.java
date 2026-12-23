package com.massagedesk.api.schedule;

import com.massagedesk.api.schedule.SlotCalculator.Interval;
import com.massagedesk.api.schedule.SlotCalculator.WorkingBlock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

/**
 * Snapshot of the free time for one service over the local days {@code [from, until)}. Everything
 * it needs was read when it was created; the starts of a day are computed in code without the
 * database.
 */
public final class FreeTime {

    private final LocalDate from;
    private final LocalDate until;
    private final ZoneId zone;
    private final Duration duration;
    private final Duration step;
    private final Instant notBefore;
    private final Map<DayOfWeek, List<WorkingBlock>> blocks;
    private final List<Interval> busy;
    private final SlotCalculator calculator = new SlotCalculator();

    FreeTime(
            LocalDate from,
            LocalDate until,
            ZoneId zone,
            Duration duration,
            Duration step,
            Instant notBefore,
            Map<DayOfWeek, List<WorkingBlock>> blocks,
            List<Interval> busy) {
        this.from = from;
        this.until = until;
        this.zone = zone;
        this.duration = duration;
        this.step = step;
        this.notBefore = notBefore;
        this.blocks = Map.copyOf(blocks);
        this.busy = List.copyOf(busy);
    }

    /**
     * Returns the free starts of one day.
     *
     * @throws IllegalArgumentException when the day is outside the loaded range
     */
    public SlotService.DaySlots day(LocalDate day) {
        if (day.isBefore(from) || !day.isBefore(until)) {
            throw new IllegalArgumentException("day " + day + " is outside " + from + " .. " + until);
        }
        Instant dayStart = day.atStartOfDay(zone).toInstant();
        Instant dayEnd = day.plusDays(1).atStartOfDay(zone).toInstant();
        List<Interval> dayBusy = busy.stream()
                .filter(i -> i.overlaps(dayStart, dayEnd))
                .toList();
        List<Instant> starts = calculator.freeStarts(new SlotCalculator.Request(
                day,
                zone,
                blocks.getOrDefault(day.getDayOfWeek(), List.of()),
                dayBusy,
                duration,
                step,
                notBefore));
        return new SlotService.DaySlots(day, zone, duration, starts);
    }
}
