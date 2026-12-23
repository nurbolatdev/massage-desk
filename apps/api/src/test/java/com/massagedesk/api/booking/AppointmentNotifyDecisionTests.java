package com.massagedesk.api.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.jayway.jsonpath.JsonPath;
import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.clients.Client;
import com.massagedesk.api.clients.ClientRepository;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.schedule.MassageService;
import com.massagedesk.api.schedule.MassageServiceRepository;
import com.massagedesk.api.schedule.WorkingHours;
import com.massagedesk.api.schedule.WorkingHoursRepository;
import com.massagedesk.api.security.StaffRole;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The decision whether to tell the client, as stored on the appointment and in its events. Not
 * {@code @Transactional}: a refused move must really roll back. Rows are deleted in {@link #cleanUp()}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
class AppointmentNotifyDecisionTests {

    private static final UUID STAFF_ID = UUID.fromString("00000000-0000-0000-0000-000000000106");
    private static final String TEN = "2026-11-03T10:00:00+05:00";
    private static final String ONE = "2026-11-03T13:00:00+05:00";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ClientRepository clients;

    @Autowired
    private MassageServiceRepository services;

    @Autowired
    private WorkingHoursRepository workingHours;

    @Autowired
    private JdbcTemplate jdbc;

    private UUID clientId;
    private UUID serviceId;
    private UUID hoursId;

    @BeforeEach
    void setUp() {
        hoursId = workingHours.saveAndFlush(
                new WorkingHours(DayOfWeek.TUESDAY, LocalTime.of(10, 0), LocalTime.of(16, 0))).getId();
        clientId = clients.saveAndFlush(new Client("+998900000506", "Notify client")).getId();
        serviceId = services.saveAndFlush(
                new MassageService("Notify", 60, new BigDecimal("100000.00"), 1)).getId();
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("delete from idempotency_keys where user_id = ?", STAFF_ID);
        jdbc.update("""
                delete from events where entity_id in (select id from appointments where client_id = ?)
                """, clientId);
        jdbc.update("delete from appointments where client_id = ?", clientId);
        jdbc.update("delete from clients where id = ?", clientId);
        jdbc.update("delete from services where id = ?", serviceId);
        jdbc.update("delete from working_hours where id = ?", hoursId);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void createStoresTheDecision(boolean notify) throws Exception {
        String id = create(TEN, ",\"notifyClient\":" + notify);

        assertThat(column(id)).isEqualTo(notify);
        assertThat(payloads(id, "appointment_created")).containsExactly(String.valueOf(notify));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", ",\"notifyClient\":null"})
    void createWithoutADecisionStoresNone(String field) throws Exception {
        String id = create(TEN, field);

        assertThat(column(id)).isNull();
        assertThat(payloads(id, "appointment_created")).containsExactly("absent");
    }

    @Test
    void rescheduleReplacesTheDecision() throws Exception {
        String id = create(TEN, ",\"notifyClient\":true");

        assertThat(reschedule(id, ONE, ",\"notifyClient\":false").getStatus()).isEqualTo(200);

        assertThat(column(id)).isFalse();
        assertThat(payloads(id, "appointment_rescheduled")).containsExactly("false");
    }

    @Test
    void rescheduleWithoutADecisionKeepsIt() throws Exception {
        String id = create(TEN, ",\"notifyClient\":true");

        assertThat(reschedule(id, ONE, "").getStatus()).isEqualTo(200);

        assertThat(column(id)).isTrue();
        assertThat(payloads(id, "appointment_rescheduled")).containsExactly("absent");
    }

    @Test
    void refusedRescheduleKeepsTheDecision() throws Exception {
        String id = create(TEN, ",\"notifyClient\":true");
        create(ONE, "");

        assertThat(reschedule(id, ONE, ",\"notifyClient\":false").getStatus()).isEqualTo(409);

        assertThat(column(id)).isTrue();
        assertThat(payloads(id, "appointment_rescheduled")).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"yes\"", "\"true\"", "1", "{}"})
    void nonBooleanIsBadRequest(String value) throws Exception {
        String field = ",\"notifyClient\":" + value;

        assertThat(send("/appointments", createBody(TEN, field), null).getStatus()).isEqualTo(400);
        String id = create(TEN, "");
        assertThat(reschedule(id, ONE, field).getStatus()).isEqualTo(400);
        assertThat(column(id)).isNull();
    }

    @Test
    void replayKeepsTheFirstDecision() throws Exception {
        String key = UUID.randomUUID().toString();

        MockHttpServletResponse first = send("/appointments", createBody(TEN, ",\"notifyClient\":true"), key);
        MockHttpServletResponse second = send("/appointments", createBody(TEN, ",\"notifyClient\":false"), key);

        assertThat(first.getStatus()).isEqualTo(201);
        assertThat(second.getStatus()).isEqualTo(201);
        String id = JsonPath.read(first.getContentAsString(), "$.id");
        assertThat(column(id)).isTrue();
        assertThat(payloads(id, "appointment_created")).containsExactly("true");
    }

    private String createBody(String start, String field) {
        return "{\"clientId\":\"%s\",\"serviceId\":\"%s\",\"start\":\"%s\"%s}"
                .formatted(clientId, serviceId, start, field);
    }

    private String create(String start, String field) throws Exception {
        MockHttpServletResponse response = send("/appointments", createBody(start, field), null);
        assertThat(response.getStatus()).isEqualTo(201);
        return JsonPath.read(response.getContentAsString(), "$.id");
    }

    private MockHttpServletResponse reschedule(String id, String start, String field) throws Exception {
        return send("/appointments/" + id + "/reschedule", "{\"start\":\"%s\"%s}".formatted(start, field), null);
    }

    private MockHttpServletResponse send(String path, String json, String key) throws Exception {
        var request = post(path)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json)
                .with(jwt().jwt(j -> j.subject(STAFF_ID.toString()))
                        .authorities(new SimpleGrantedAuthority(StaffRole.MASTER.authority())));
        if (key != null) {
            request = request.header("Idempotency-Key", key);
        }
        return mvc.perform(request).andReturn().getResponse();
    }

    private Boolean column(String id) {
        return jdbc.queryForObject(
                "select notify_client from appointments where id = ?", Boolean.class, UUID.fromString(id));
    }

    /** The {@code notify_client} of each event of this type, "absent" when the payload has no such key. */
    private List<String> payloads(String id, String type) {
        return jdbc.queryForList(
                "select coalesce(payload->>'notify_client', 'absent') from events where entity_id = ? and type = ?",
                String.class, UUID.fromString(id), type);
    }
}
