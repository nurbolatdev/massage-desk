package com.massagedesk.api.stats;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Overview statistics for a calendar period in the master's time zone. */
public record OverviewStatsResponse(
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
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) PeriodTotalsResponse current,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) PeriodTotalsResponse previous,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<DailyBookingsResponse> days,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<ServiceRevenueResponse> services,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) RepeatClientsResponse repeatClients) {

    public record PeriodTotalsResponse(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "bookings that are not cancelled, including upcoming ones")
            long appointments,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long botAppointments,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long manualAppointments,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"integer", "null"},
                    description = "rounded percent of appointments; null when there are none")
            Integer botPercent,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long noShows,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"integer", "null"},
                    description = "rounded percent of appointments; null when there are none")
            Integer noShowPercent,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "done appointments and confirmed ones that have ended")
            long visits,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "sum of current service prices over visits")
            BigDecimal revenue) {

        static PeriodTotalsResponse from(StatsQueries.Totals totals) {
            return new PeriodTotalsResponse(
                    totals.appointments(),
                    totals.botAppointments(),
                    totals.manualAppointments(),
                    percent(totals.botAppointments(), totals.appointments()),
                    totals.noShows(),
                    percent(totals.noShows(), totals.appointments()),
                    totals.visits(),
                    totals.revenue());
        }
    }

    public record DailyBookingsResponse(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDate day,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long bot,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long manual) {

        static DailyBookingsResponse from(StatsQueries.DayCount dayCount) {
            return new DailyBookingsResponse(dayCount.day(), dayCount.bot(), dayCount.manual());
        }
    }

    public record ServiceRevenueResponse(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) UUID serviceId,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String name,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int durationMin,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "bookings that are not cancelled, including upcoming ones")
            long appointments,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "sum of current service prices over visits")
            BigDecimal revenue) {

        static ServiceRevenueResponse from(StatsQueries.ServiceRevenue service) {
            return new ServiceRevenueResponse(
                    service.serviceId(),
                    service.name(),
                    service.durationMin(),
                    service.appointments(),
                    service.revenue());
        }
    }

    public record RepeatClientsResponse(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "clients with a booking in the period")
            long clients,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED,
                    description = "of them, clients with a visit before the period")
            long repeatClients,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, types = {"integer", "null"},
                    description = "rounded percent of clients; null when there are none")
            Integer percent) {

        static RepeatClientsResponse from(StatsQueries.RepeatClients repeat) {
            return new RepeatClientsResponse(
                    repeat.clients(),
                    repeat.repeatClients(),
                    OverviewStatsResponse.percent(repeat.repeatClients(), repeat.clients()));
        }
    }

    static Integer percent(long part, long total) {
        return total == 0 ? null : (int) Math.round(part * 100.0 / total);
    }

    static OverviewStatsResponse from(StatsService.OverviewView view) {
        return new OverviewStatsResponse(
                view.period().param(),
                view.current().from(),
                view.current().to(),
                view.previous().from(),
                view.previous().to(),
                view.zone().getId(),
                PeriodTotalsResponse.from(view.currentTotals()),
                PeriodTotalsResponse.from(view.previousTotals()),
                view.days().stream().map(DailyBookingsResponse::from).toList(),
                view.services().stream().map(ServiceRevenueResponse::from).toList(),
                RepeatClientsResponse.from(view.repeatClients()));
    }
}
