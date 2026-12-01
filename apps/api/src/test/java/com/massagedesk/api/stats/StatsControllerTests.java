package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.security.StaffRole;
import java.math.BigDecimal;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class StatsControllerTests {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private JdbcTemplate jdbc;

    private StatsFixture.Ids ids;

    @BeforeEach
    void setUp() {
        jdbc.update("update settings set time_zone = 'Asia/Tashkent'");
        ids = StatsFixture.insert(jdbc);
    }

    private ResultActions send(MockHttpServletRequestBuilder request, StaffRole role) throws Exception {
        return mvc.perform(request.with(jwt().authorities(new SimpleGrantedAuthority(role.authority()))));
    }

    @Test
    void returnsWeekOverviewForMaster() throws Exception {
        String body = send(
                        get("/stats/overview").param("period", "week").param("date", "2019-03-13"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/json"))
                .andExpect(jsonPath("$.period").value("week"))
                .andExpect(jsonPath("$.from").value("2019-03-11"))
                .andExpect(jsonPath("$.to").value("2019-03-17"))
                .andExpect(jsonPath("$.previousFrom").value("2019-03-04"))
                .andExpect(jsonPath("$.previousTo").value("2019-03-10"))
                .andExpect(jsonPath("$.timeZone").value("Asia/Tashkent"))
                .andExpect(jsonPath("$.current.appointments").value(4))
                .andExpect(jsonPath("$.current.botAppointments").value(3))
                .andExpect(jsonPath("$.current.manualAppointments").value(1))
                .andExpect(jsonPath("$.current.botPercent").value(75))
                .andExpect(jsonPath("$.current.noShows").value(1))
                .andExpect(jsonPath("$.current.noShowPercent").value(25))
                .andExpect(jsonPath("$.current.visits").value(3))
                .andExpect(jsonPath("$.previous.appointments").value(2))
                .andExpect(jsonPath("$.previous.botAppointments").value(1))
                .andExpect(jsonPath("$.previous.manualAppointments").value(1))
                .andExpect(jsonPath("$.previous.botPercent").value(50))
                .andExpect(jsonPath("$.previous.noShows").value(0))
                .andExpect(jsonPath("$.previous.noShowPercent").value(0))
                .andExpect(jsonPath("$.previous.visits").value(2))
                .andExpect(jsonPath("$.days.length()").value(7))
                .andExpect(jsonPath("$.days[0].day").value("2019-03-11"))
                .andExpect(jsonPath("$.days[0].bot").value(1))
                .andExpect(jsonPath("$.days[0].manual").value(0))
                .andExpect(jsonPath("$.days[3].day").value("2019-03-14"))
                .andExpect(jsonPath("$.days[3].bot").value(0))
                .andExpect(jsonPath("$.days[3].manual").value(0))
                .andExpect(jsonPath("$.services.length()").value(2))
                .andExpect(jsonPath("$.services[0].serviceId").value(ids.serviceA().toString()))
                .andExpect(jsonPath("$.services[0].name").value("Stats Full"))
                .andExpect(jsonPath("$.services[0].appointments").value(3))
                .andExpect(jsonPath("$.services[0].durationMin").value(90))
                .andExpect(jsonPath("$.services[1].serviceId").value(ids.serviceB().toString()))
                .andExpect(jsonPath("$.services[1].name").value("Stats Back"))
                .andExpect(jsonPath("$.services[1].appointments").value(1))
                .andExpect(jsonPath("$.services[1].durationMin").value(60))
                .andExpect(jsonPath("$.repeatClients.clients").value(3))
                .andExpect(jsonPath("$.repeatClients.repeatClients").value(2))
                .andExpect(jsonPath("$.repeatClients.percent").value(67))
                .andReturn()
                .getResponse()
                .getContentAsString();

        BigDecimal currentRevenue = new BigDecimal(JsonPath.read(body, "$.current.revenue").toString());
        assertThat(currentRevenue).isEqualByComparingTo("32000.00");

        BigDecimal previousRevenue = new BigDecimal(JsonPath.read(body, "$.previous.revenue").toString());
        assertThat(previousRevenue).isEqualByComparingTo("16000.00");

        BigDecimal firstServiceRevenue = new BigDecimal(JsonPath.read(body, "$.services[0].revenue").toString());
        assertThat(firstServiceRevenue).isEqualByComparingTo("24000.00");
    }

    @Test
    void allowsAdminRole() throws Exception {
        send(get("/stats/overview").param("period", "week").param("date", "2019-03-13"), StaffRole.ADMIN)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("week"))
                .andExpect(jsonPath("$.current.appointments").value(4));
    }

    @Test
    void requiresToken() throws Exception {
        mvc.perform(get("/stats/overview")).andExpect(status().isUnauthorized());
    }

    @Test
    void defaultsToCurrentWeekInMasterTimeZone() throws Exception {
        send(get("/stats/overview"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("week"))
                .andExpect(jsonPath("$.from").value("2026-11-02"))
                .andExpect(jsonPath("$.to").value("2026-11-08"))
                .andExpect(jsonPath("$.previousFrom").value("2026-10-26"))
                .andExpect(jsonPath("$.previousTo").value("2026-11-01"))
                .andExpect(jsonPath("$.timeZone").value("Asia/Tashkent"))
                .andExpect(jsonPath("$.days.length()").value(7));
    }

    @Test
    void returnsMonthAndQuarterPeriods() throws Exception {
        send(get("/stats/overview").param("period", "month").param("date", "2019-03-13"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("month"))
                .andExpect(jsonPath("$.from").value("2019-03-01"))
                .andExpect(jsonPath("$.to").value("2019-03-31"))
                .andExpect(jsonPath("$.days.length()").value(31));

        send(get("/stats/overview").param("period", "quarter").param("date", "2019-03-13"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("quarter"))
                .andExpect(jsonPath("$.from").value("2019-01-01"))
                .andExpect(jsonPath("$.to").value("2019-03-31"))
                .andExpect(jsonPath("$.days.length()").value(90));
    }

    @Test
    void returnsNullPercentagesWithPresentKeysForEmptyWeek() throws Exception {
        String body = send(get("/stats/overview").param("date", "2031-01-15"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.current.appointments").value(0))
                .andExpect(jsonPath("$.current.botPercent").value(nullValue()))
                .andExpect(jsonPath("$.current.noShowPercent").value(nullValue()))
                .andExpect(jsonPath("$.repeatClients.clients").value(0))
                .andExpect(jsonPath("$.repeatClients.repeatClients").value(0))
                .andExpect(jsonPath("$.repeatClients.percent").value(nullValue()))
                .andExpect(jsonPath("$.services.length()").value(0))
                .andExpect(jsonPath("$.days.length()").value(7))
                .andReturn()
                .getResponse()
                .getContentAsString();

        Map<String, Object> current = JsonPath.read(body, "$.current");
        assertThat(current).containsKeys("botPercent", "noShowPercent");

        Map<String, Object> repeatClients = JsonPath.read(body, "$.repeatClients");
        assertThat(repeatClients).containsKeys("percent");
    }

    @Test
    void rejectsInvalidPeriodAndDateWithProblemJson() throws Exception {
        for (String[] param : new String[][] {
            {"period", "year"},
            {"date", "abc"},
            {"date", "1999-12-31"},
            {"date", "2101-01-01"}
        }) {
            send(get("/stats/overview").param(param[0], param[1]), StaffRole.MASTER)
                    .andExpect(status().isBadRequest())
                    .andExpect(content().contentTypeCompatibleWith("application/problem+json"));
        }
    }

    @Test
    void percentRoundsToNearestIntegerAndReturnsNullForZeroTotal() {
        assertThat(OverviewStatsResponse.percent(2, 3)).isEqualTo(67);
        assertThat(OverviewStatsResponse.percent(1, 4)).isEqualTo(25);
        assertThat(OverviewStatsResponse.percent(0, 5)).isEqualTo(0);
        assertThat(OverviewStatsResponse.percent(0, 0)).isNull();
    }

    @Test
    void acceptsTheFirstAndLastAllowedDay() throws Exception {
        send(get("/stats/overview").param("date", "2000-01-01"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.from").value("1999-12-27"));

        send(get("/stats/overview").param("period", "quarter").param("date", "2100-12-31"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.from").value("2100-10-01"))
                .andExpect(jsonPath("$.to").value("2100-12-31"));
    }

    @Test
    void rejectsRepeatedDateAndRepeatedPeriod() throws Exception {
        send(get("/stats/overview").param("date", "2019-03-13", "2019-03-14"), StaffRole.MASTER)
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"));

        send(get("/stats/overview").param("period", "week", "month"), StaffRole.MASTER)
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"));
    }

    @Test
    void keepsTwoDecimalsInRevenueOfAnEmptyPeriod() throws Exception {
        String body = send(get("/stats/overview").param("date", "2031-01-15"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(body).contains("\"revenue\":0.00");
    }
}
