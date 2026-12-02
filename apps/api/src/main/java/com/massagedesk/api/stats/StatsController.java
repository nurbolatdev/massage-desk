package com.massagedesk.api.stats;

import com.massagedesk.api.errors.ApiProblem;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Pattern;
import java.time.LocalDate;
import java.util.Objects;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Dashboard statistics endpoints for the master and admin roles. */
@Tag(name = "stats")
@RestController
@RequestMapping("/stats")
class StatsController {

    private static final LocalDate MIN_DAY = LocalDate.of(2000, 1, 1);
    private static final LocalDate MAX_DAY = LocalDate.of(2100, 12, 31);

    private final StatsService stats;
    private final StatsActivityService activity;

    StatsController(StatsService stats, StatsActivityService activity) {
        this.stats = Objects.requireNonNull(stats, "stats");
        this.activity = Objects.requireNonNull(activity, "activity");
    }

    @Operation(summary = "Bookings, revenue, bot share, no-shows and repeat clients for a week, month or quarter")
    @ApiResponse(responseCode = "200", description = "statistics of the period and totals of the period before")
    @ApiResponse(responseCode = "400", description = "invalid period or date",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @GetMapping(value = "/overview", produces = MediaType.APPLICATION_JSON_VALUE)
    OverviewStatsResponse getOverviewStats(
            @Parameter(
                    description = "week (Monday to Sunday), month or quarter; calendar periods in the master's time zone",
                    schema = @Schema(allowableValues = {"week", "month", "quarter"}, defaultValue = "week"))
            @RequestParam(defaultValue = "week")
            @Pattern(regexp = "^(week|month|quarter)$")
            String period,
            @Parameter(
                    description = "any local day inside the period, YYYY-MM-DD; today in the master's time zone when missing")
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
            LocalDate date,
            HttpServletRequest request) {
        checkDate(date, request);
        return OverviewStatsResponse.from(stats.overview(StatsPeriod.fromParam(period), date));
    }

    @Operation(summary = "Busy hours, first response time and the conversation funnel for a week, month or quarter")
    @ApiResponse(responseCode = "200",
            description = "busy hours and funnel of the period, first response time of the period and the period before")
    @ApiResponse(responseCode = "400", description = "invalid period or date",
            content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                    schema = @Schema(implementation = ApiProblem.class)))
    @GetMapping(value = "/activity", produces = MediaType.APPLICATION_JSON_VALUE)
    ActivityStatsResponse getActivityStats(
            @Parameter(
                    description = "week (Monday to Sunday), month or quarter; calendar periods in the master's time zone",
                    schema = @Schema(allowableValues = {"week", "month", "quarter"}, defaultValue = "week"))
            @RequestParam(defaultValue = "week")
            @Pattern(regexp = "^(week|month|quarter)$")
            String period,
            @Parameter(
                    description = "any local day inside the period, YYYY-MM-DD; today in the master's time zone when missing")
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
            LocalDate date,
            HttpServletRequest request) {
        checkDate(date, request);
        return ActivityStatsResponse.from(activity.activity(StatsPeriod.fromParam(period), date));
    }

    private static void checkDate(LocalDate date, HttpServletRequest request) {
        if (request.getParameterValues("date") != null && request.getParameterValues("date").length > 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "date must be given once");
        }
        if (date != null && (date.isBefore(MIN_DAY) || date.isAfter(MAX_DAY))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "date must be within 2000-01-01..2100-12-31");
        }
    }
}
