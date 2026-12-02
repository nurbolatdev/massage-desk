package com.massagedesk.api.stats;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

/** Busy hours, first response time and conversation funnel for a calendar period in the master's time zone. */
public record ActivityStatsResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, allowableValues = {"week", "month", "quarter"})
        String period,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "first local day, inclusive")
        LocalDate from,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "last local day, inclusive")
        LocalDate to,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "first local day of the previous period, inclusive")
        LocalDate previousFrom,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                description = "last local day of the previous period, inclusive")
        LocalDate previousTo,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "IANA time zone id")
        String timeZone,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "7 rows, Monday to Sunday")
        List<BusyHoursResponse> busyHours,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) FirstResponseTimeResponse firstResponse,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) ConversationFunnelResponse funnel) {

    public record BusyHoursResponse(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "ISO day of week, 1 = Monday … 7 = Sunday")
            int weekday,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "24 values: bookings that are not cancelled starting at local hour 0..23")
            List<Long> appointments) {

        static BusyHoursResponse from(StatsActivityService.WeekdayHours hours) {
            return new BusyHoursResponse(hours.weekday(), hours.appointments());
        }
    }

    public record FirstResponseTimeResponse(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"integer", "null"},
                    description = "median seconds from a client message that starts a turn to the next outgoing message, in the period; null without data")
            Long medianSeconds,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"integer", "null"},
                    description = "the same for the previous period")
            Long previousMedianSeconds) {

        static FirstResponseTimeResponse from(Long medianSeconds, Long previousMedianSeconds) {
            return new FirstResponseTimeResponse(medianSeconds, previousMedianSeconds);
        }
    }

    public record ConversationFunnelResponse(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "conversations with a client message in the period")
            long wrote,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"integer", "null"},
                    description = "not recorded yet; always null")
            Long offeredTime,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "of them, with a booking that is not cancelled created after their first message in the period")
            long booked,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "of them, with a visit among those bookings")
            long came,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"integer", "null"},
                    description = "rounded percent of booked among wrote; null when nobody wrote")
            Integer conversionPercent,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "conversations where the master wrote in the period")
            long handedToMaster) {

        static ConversationFunnelResponse from(StatsFunnelQueries.Funnel funnel) {
            return new ConversationFunnelResponse(
                    funnel.wrote(),
                    null,
                    funnel.booked(),
                    funnel.came(),
                    OverviewStatsResponse.percent(funnel.booked(), funnel.wrote()),
                    funnel.handedToMaster());
        }
    }

    static ActivityStatsResponse from(StatsActivityService.ActivityView view) {
        return new ActivityStatsResponse(
                view.period().param(),
                view.current().from(),
                view.current().to(),
                view.previous().from(),
                view.previous().to(),
                view.zone().getId(),
                view.busyHours().stream().map(BusyHoursResponse::from).toList(),
                FirstResponseTimeResponse.from(view.firstResponseSeconds(), view.previousFirstResponseSeconds()),
                ConversationFunnelResponse.from(view.funnel()));
    }
}
