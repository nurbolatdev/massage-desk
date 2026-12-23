package com.massagedesk.api.messaging;

import static com.massagedesk.api.messaging.OutboundRows.conversation;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.clients.ClientService;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.security.StaffRole;
import jakarta.persistence.EntityManager;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class ConversationModeTests {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ConversationStore store;

    @Autowired
    private ClientService clients;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private EntityManager entityManager;

    @Test
    void takingOverWritesOneEventAndTheClientWaits() throws Exception {
        UUID id = newConversation("+998900001431");
        store.addInbound(id, "wamid.mode-1", "Здравствуйте", NOW.minus(Duration.ofHours(1)));

        change(id, "{\"humanMode\": true}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id.toString()))
                .andExpect(jsonPath("$.humanMode").value(true))
                .andExpect(jsonPath("$.waiting").value(true));

        assertThat(flags(id)).containsEntry("human_mode", true);
        assertThat(events(id)).containsExactly(event("master", true));
    }

    @Test
    void repeatingTheModeWritesNoSecondEvent() throws Exception {
        UUID id = newConversation("+998900001432");

        change(id, "{\"humanMode\": true}").andExpect(status().isOk());
        change(id, "{\"humanMode\": true}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.humanMode").value(true));

        assertThat(events(id)).hasSize(1);
    }

    @Test
    void handingBackToTheBotClearsTheRequestForHelp() throws Exception {
        UUID id = newConversation("+998900001433");
        store.addInbound(id, "wamid.mode-2", "Здравствуйте", NOW.minus(Duration.ofHours(1)));
        setFlags(id, true, true);

        change(id, "{\"humanMode\": false}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.humanMode").value(false))
                .andExpect(jsonPath("$.waiting").value(false));

        assertThat(flags(id)).containsEntry("human_mode", false).containsEntry("needs_attention", false);
        assertThat(events(id)).containsExactly(event("master", false));
    }

    @Test
    void takingOverKeepsTheRequestForHelp() throws Exception {
        UUID id = newConversation("+998900001434");
        setFlags(id, false, true);

        change(id, "{\"humanMode\": true}").andExpect(status().isOk());

        assertThat(flags(id)).containsEntry("human_mode", true).containsEntry("needs_attention", true);
    }

    @Test
    void confirmingTheBotClearsTheRequestForHelpWithoutAnEvent() throws Exception {
        UUID id = newConversation("+998900001435");
        setFlags(id, false, true);

        change(id, "{\"humanMode\": false}").andExpect(status().isOk());

        assertThat(flags(id)).containsEntry("needs_attention", false);
        assertThat(events(id)).isEmpty();
    }

    @Test
    void adminIsTheActorOfTheirChange() throws Exception {
        UUID id = newConversation("+998900001436");

        change(id, "{\"humanMode\": true}", StaffRole.ADMIN).andExpect(status().isOk());

        assertThat(events(id)).containsExactly(event("admin", true));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"humanMode\": null}"})
    void missingModeIsBadRequest(String body) throws Exception {
        UUID id = newConversation("+998900001437");

        change(id, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        assertThat(events(id)).isEmpty();
    }

    @Test
    void unknownConversationIsNotFound() throws Exception {
        UUID id = UUID.randomUUID();

        change(id, "{\"humanMode\": true}")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("CONVERSATION_NOT_FOUND"));

        assertThat(events(id)).isEmpty();
    }

    private ResultActions change(UUID id, String body) throws Exception {
        return change(id, body, StaffRole.MASTER);
    }

    private ResultActions change(UUID id, String body, StaffRole role) throws Exception {
        return mvc.perform(patch("/conversations/" + id)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .with(jwt().jwt(j -> j.subject(UUID.randomUUID().toString()))
                        .authorities(new SimpleGrantedAuthority(role.authority()))));
    }

    private UUID newConversation(String phone) {
        return conversation(clients, store, jdbc, phone, null);
    }

    private void setFlags(UUID id, boolean humanMode, boolean needsAttention) {
        jdbc.update("update conversations set human_mode = ?, needs_attention = ? where id = ?",
                humanMode, needsAttention, id);
    }

    private Map<String, Object> flags(UUID id) {
        return jdbc.queryForMap("select human_mode, needs_attention from conversations where id = ?", id);
    }

    private List<Map<String, Object>> events(UUID id) {
        entityManager.flush();
        return jdbc.queryForList("""
                select type, entity_type, actor, payload::text as payload
                from events
                where entity_id = ?""", id);
    }

    private static Map<String, Object> event(String actor, boolean humanMode) {
        return Map.of(
                "type", "conversation_mode_changed",
                "entity_type", "conversation",
                "actor", actor,
                "payload", "{\"human_mode\": " + humanMode + "}");
    }
}
