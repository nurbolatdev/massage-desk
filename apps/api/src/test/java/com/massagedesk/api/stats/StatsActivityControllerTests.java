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
class StatsActivityControllerTests {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc.update("update settings set time_zone = 'Asia/Tashkent'");
        StatsFixture.Ids ids = StatsFixture.insert(jdbc);
        StatsFixture.insertActivity(jdbc, ids);
    }

    private ResultActions send(MockHttpServletRequestBuilder request, StaffRole role) throws Exception {
        return mvc.perform(request.with(jwt().authorities(new SimpleGrantedAuthority(role.authority()))));
    }

    @Test
    void returnsWeekActivityForMaster() throws Exception {
        String body = send(
                        get("/stats/activity").param("period", "week").param("date", "2019-03-13"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/json"))
                .andExpect(jsonPath("$.period").value("week"))
                .andExpect(jsonPath("$.from").value("2019-03-11"))
                .andExpect(jsonPath("$.to").value("2019-03-17"))
                .andExpect(jsonPath("$.previousFrom").value("2019-03-04"))
                .andExpect(jsonPath("$.previousTo").value("2019-03-10"))
                .andExpect(jsonPath("$.timeZone").value("Asia/Tashkent"))
                .andExpect(jsonPath("$.busyHours.length()").value(7))
                .andExpect(jsonPath("$.busyHours[0].weekday").value(1))
                .andExpect(jsonPath("$.busyHours[6].weekday").value(7))
                .andExpect(jsonPath("$.busyHours[0].appointments.length()").value(24))
                .andExpect(jsonPath("$.busyHours[0].appointments[0]").value(1))
                .andExpect(jsonPath("$.busyHours[4].appointments[10]").value(1))
                .andExpect(jsonPath("$.busyHours[6].appointments[21]").value(1))
                .andExpect(jsonPath("$.busyHours[3].appointments[10]").value(0))
                .andExpect(jsonPath("$.firstResponse.medianSeconds").value(83))
                .andExpect(jsonPath("$.firstResponse.previousMedianSeconds").value(90))
                .andExpect(jsonPath("$.funnel.wrote").value(2))
                .andExpect(jsonPath("$.funnel.offeredTime").value(nullValue()))
                .andExpect(jsonPath("$.funnel.booked").value(1))
                .andExpect(jsonPath("$.funnel.came").value(1))
                .andExpect(jsonPath("$.funnel.conversionPercent").value(50))
                .andExpect(jsonPath("$.funnel.handedToMaster").value(1))
                .andReturn()
                .getResponse()
                .getContentAsString();

        Map<String, Object> funnel = JsonPath.read(body, "$.funnel");
        assertThat(funnel).containsKeys("offeredTime");
    }

    @Test
    void allowsAdminRole() throws Exception {
        send(get("/stats/activity").param("period", "week").param("date", "2019-03-13"), StaffRole.ADMIN)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("week"))
                .andExpect(jsonPath("$.funnel.wrote").value(2));
    }

    @Test
    void requiresToken() throws Exception {
        mvc.perform(get("/stats/activity")).andExpect(status().isUnauthorized());
    }

    @Test
    void defaultsToCurrentWeekInMasterTimeZone() throws Exception {
        send(get("/stats/activity"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("week"))
                .andExpect(jsonPath("$.from").value("2026-11-02"))
                .andExpect(jsonPath("$.to").value("2026-11-08"))
                .andExpect(jsonPath("$.previousFrom").value("2026-10-26"))
                .andExpect(jsonPath("$.previousTo").value("2026-11-01"))
                .andExpect(jsonPath("$.timeZone").value("Asia/Tashkent"))
                .andExpect(jsonPath("$.busyHours.length()").value(7));
    }

    @Test
    void returnsMonthPeriod() throws Exception {
        send(get("/stats/activity").param("period", "month").param("date", "2019-03-13"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("month"))
                .andExpect(jsonPath("$.from").value("2019-03-01"))
                .andExpect(jsonPath("$.to").value("2019-03-31"))
                .andExpect(jsonPath("$.busyHours.length()").value(7));
    }

    @Test
    void returnsNullNullableFieldsWithPresentKeysForEmptyWeek() throws Exception {
        String body = send(get("/stats/activity").param("date", "2031-01-15"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.busyHours.length()").value(7))
                .andExpect(jsonPath("$.firstResponse.medianSeconds").value(nullValue()))
                .andExpect(jsonPath("$.firstResponse.previousMedianSeconds").value(nullValue()))
                .andExpect(jsonPath("$.funnel.wrote").value(0))
                .andExpect(jsonPath("$.funnel.offeredTime").value(nullValue()))
                .andExpect(jsonPath("$.funnel.booked").value(0))
                .andExpect(jsonPath("$.funnel.came").value(0))
                .andExpect(jsonPath("$.funnel.conversionPercent").value(nullValue()))
                .andExpect(jsonPath("$.funnel.handedToMaster").value(0))
                .andReturn()
                .getResponse()
                .getContentAsString();

        Map<String, Object> firstResponse = JsonPath.read(body, "$.firstResponse");
        assertThat(firstResponse).containsKeys("medianSeconds", "previousMedianSeconds");

        Map<String, Object> funnel = JsonPath.read(body, "$.funnel");
        assertThat(funnel).containsKeys("offeredTime", "conversionPercent");
    }

    @Test
    void rejectsInvalidPeriodAndDateWithProblemJson() throws Exception {
        for (String[] param : new String[][] {
            {"period", "year"},
            {"date", "abc"},
            {"date", "1999-12-31"},
            {"date", "2101-01-01"}
        }) {
            send(get("/stats/activity").param(param[0], param[1]), StaffRole.MASTER)
                    .andExpect(status().isBadRequest())
                    .andExpect(content().contentTypeCompatibleWith("application/problem+json"));
        }
    }

    @Test
    void rejectsRepeatedDateAndRepeatedPeriod() throws Exception {
        send(get("/stats/activity").param("date", "2019-03-13", "2019-03-14"), StaffRole.MASTER)
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"));

        send(get("/stats/activity").param("period", "week", "month"), StaffRole.MASTER)
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"));
    }

    @Test
    void acceptsTheFirstAndLastAllowedDay() throws Exception {
        send(get("/stats/activity").param("date", "2000-01-01"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.from").value("1999-12-27"));

        send(get("/stats/activity").param("period", "quarter").param("date", "2100-12-31"), StaffRole.MASTER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.from").value("2100-10-01"))
                .andExpect(jsonPath("$.to").value("2100-12-31"));
    }
}
