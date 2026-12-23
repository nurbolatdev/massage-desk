package com.massagedesk.api.messaging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.messaging.WebhookDeliveries.Rejection;
import com.massagedesk.api.security.StaffRole;
import jakarta.persistence.EntityManager;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
@Import(TestcontainersConfiguration.class)
@Transactional
class WebhookLogControllerTests {

    private static final String PATH = "/admin/webhook-deliveries";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private WebhookDeliveries deliveries;

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void clearWebhookLogs() {
        jdbc.update("delete from webhook_logs");
    }

    @Test
    void onlyAdminReadsTheLog() throws Exception {
        mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        mvc.perform(get(PATH).with(jwt())).andExpect(status().isForbidden());
        mvc.perform(get(PATH).with(jwt().authorities(new SimpleGrantedAuthority(StaffRole.MASTER.authority()))))
                .andExpect(status().isForbidden());
        send(get(PATH)).andExpect(status().isOk());
    }

    @Test
    void showsADeliveryWithoutItsContent() throws Exception {
        deliveries.accept("""
                {"object": "whatsapp_business_account", "entry": [{"changes": [{"value": {
                  "contacts": [{"profile": {"name": "Gulnora"}, "wa_id": "998900001777"}],
                  "messages": [{"from": "998900001777", "id": "wamid.log-1", "timestamp": "1700000000",
                                "type": "text", "text": {"body": "Секретный текст"}}]
                }}]}]}
                """.getBytes(StandardCharsets.UTF_8));
        entityManager.flush();

        String body = body(PATH);

        assertThat(body).doesNotContain("998900001777", "Gulnora", "Секретный текст", "wamid");
        List<Map<String, Object>> rows = JsonPath.read(body, "$");
        assertThat(rows).hasSize(1);
        assertThat(rows.getFirst())
                .containsOnlyKeys("id", "kind", "detail", "signatureValid", "status", "error",
                        "receivedAt", "durationMs")
                .containsEntry("kind", "message")
                .containsEntry("detail", "text")
                .containsEntry("status", "processed")
                .containsEntry("signatureValid", true);
        assertThat((String) rows.getFirst().get("receivedAt")).endsWith("+05:00");
    }

    @Test
    void showsARejectedDeliveryWithNullFields() throws Exception {
        deliveries.reject(Rejection.INVALID_SIGNATURE);
        entityManager.flush();

        List<Map<String, Object>> rows = JsonPath.read(body(PATH), "$");

        assertThat(rows).hasSize(1);
        assertThat(rows.getFirst())
                .containsEntry("kind", "unknown")
                .containsEntry("status", "rejected")
                .containsEntry("error", "invalid_signature")
                .containsEntry("signatureValid", false)
                .containsEntry("detail", null)
                .containsEntry("durationMs", null);
    }

    @Test
    void filtersByStatusAndPagesBackwards() throws Exception {
        String processed = insert("processed", "2026-01-01T10:00:00Z");
        String older = insert("rejected", "2026-01-01T09:00:00Z");
        String newer = insert("rejected", "2026-01-01T11:00:00Z");

        assertThat(ids(PATH + "?status=rejected")).containsExactly(newer, older);
        assertThat(ids(PATH + "?limit=1&before=" + newer)).containsExactly(processed);
    }

    @ParameterizedTest
    @ValueSource(strings = {"status=abc", "status=", "before=abc", "limit=0", "limit=201"})
    void invalidQueryIsBadRequest(String query) throws Exception {
        send(get(PATH + "?" + query))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    private ResultActions send(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.with(jwt().jwt(j -> j.subject(UUID.randomUUID().toString()))
                .authorities(new SimpleGrantedAuthority(StaffRole.ADMIN.authority()))));
    }

    private String body(String path) throws Exception {
        return send(get(path)).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
    }

    private List<String> ids(String path) throws Exception {
        return JsonPath.read(body(path), "$[*].id");
    }

    private String insert(String status, String createdAt) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into webhook_logs (id, signature_valid, status, created_at)
                values (?, true, ?, cast(? as timestamptz))""", id, status, createdAt);
        return id.toString();
    }
}
