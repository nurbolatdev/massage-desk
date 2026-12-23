package com.massagedesk.api.messaging;

import static com.massagedesk.api.messaging.OutboundRows.conversation;
import static com.massagedesk.api.schedule.FixedClockConfiguration.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.clients.ClientService;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import com.massagedesk.api.security.StaffRole;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.assertj.core.api.InstanceOfAssertFactories;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
@Transactional
class ConversationsControllerTests {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ConversationStore store;

    @Autowired
    private ClientService clients;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void listsConversationWithTimesInTheMastersOffset() throws Exception {
        UUID id = newConversation("+998900001421");
        inbound(id, "wamid.api-1", NOW.minus(Duration.ofHours(1)));

        Map<String, Object> item = listed(id);

        assertThat(item)
                .containsEntry("clientName", "Aziza")
                .containsEntry("clientPhone", "+998900001421")
                .containsEntry("humanMode", false)
                .containsEntry("waiting", false);
        String at = JsonPath.read(item, "$.lastMessage.at");
        assertThat(item.get("lastMessage")).asInstanceOf(InstanceOfAssertFactories.MAP)
                .containsEntry("author", "client")
                .containsEntry("preview", "Здравствуйте");
        String closesAt = (String) item.get("windowClosesAt");
        assertThat(at).endsWith("+05:00");
        assertThat(closesAt).endsWith("+05:00");
        assertThat(OffsetDateTime.parse(at).toInstant()).isEqualTo(NOW.minus(Duration.ofHours(1)));
        assertThat(OffsetDateTime.parse(closesAt).toInstant()).isEqualTo(NOW.plus(Duration.ofHours(23)));
    }

    @Test
    void switchingTheBotOffMakesTheConversationWait() throws Exception {
        UUID id = newConversation("+998900001422");
        send(patch("/settings").contentType(MediaType.APPLICATION_JSON).content("""
                {"botEnabled": false}
                """)).andExpect(status().isOk());
        // Counted with the bot already off, so rows left by other tests do not move the difference.
        long before = waiting();

        inbound(id, "wamid.api-2", NOW.minus(Duration.ofHours(1)));

        assertThat(listed(id)).containsEntry("waiting", true);
        assertThat(waiting()).isEqualTo(before + 1);
    }

    @Test
    void conversationWithoutMessagesHasNoLastMessageAndANullWindow() throws Exception {
        UUID id = newConversation("+998900001423");

        Map<String, Object> item = listed(id);

        assertThat(item).doesNotContainKey("lastMessage");
        assertThat(item).containsEntry("windowClosesAt", null);
    }

    @ParameterizedTest
    @ValueSource(strings = {"limit=0", "limit=201", "offset=-1"})
    void invalidPageIsBadRequest(String query) throws Exception {
        send(get("/conversations?" + query))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void filtersTheListByWaitingAndHumanMode() throws Exception {
        UUID waiting = newConversation("+998900001425");
        jdbc.update("update conversations set needs_attention = true where id = ?", waiting);
        UUID human = newConversation("+998900001426");
        jdbc.update("update conversations set human_mode = true where id = ?", human);

        assertThat(listedIds("waiting=true")).contains(waiting.toString()).doesNotContain(human.toString());
        assertThat(listedIds("humanMode=true")).contains(human.toString()).doesNotContain(waiting.toString());
        assertThat(listedIds("")).contains(waiting.toString(), human.toString());
    }

    @ParameterizedTest
    @ValueSource(strings = {"waiting=abc", "humanMode=abc"})
    void invalidFilterIsBadRequest(String query) throws Exception {
        send(get("/conversations?" + query))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void readsOneConversationAsTheListShowsIt() throws Exception {
        UUID id = newConversation("+998900001424");
        inbound(id, "wamid.api-3", NOW.minus(Duration.ofHours(1)));

        Map<String, Object> one = JsonPath.read(body("/conversations/" + id), "$");

        assertThat(one).isEqualTo(listed(id));
    }

    @Test
    void unknownConversationIsNotFound() throws Exception {
        send(get("/conversations/" + UUID.randomUUID()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("conversation not found"))
                .andExpect(jsonPath("$.code").value("CONVERSATION_NOT_FOUND"));
    }

    @Test
    void malformedIdIsBadRequestAndSummaryIsNotTakenForAnId() throws Exception {
        send(get("/conversations/not-a-uuid"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        send(get("/conversations/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.waiting").isNumber());
    }

    private ResultActions send(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.with(jwt().jwt(j -> j.subject(UUID.randomUUID().toString()))
                .authorities(new SimpleGrantedAuthority(StaffRole.MASTER.authority()))));
    }

    private String body(String path) throws Exception {
        return send(get(path)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private Map<String, Object> listed(UUID id) throws Exception {
        List<Map<String, Object>> found =
                JsonPath.read(body("/conversations?limit=200"), "$[?(@.id == '" + id + "')]");
        assertThat(found).hasSize(1);
        return found.getFirst();
    }

    private List<String> listedIds(String filter) throws Exception {
        return JsonPath.read(body("/conversations?limit=200&" + filter), "$[*].id");
    }

    private long waiting() throws Exception {
        Number count = JsonPath.read(body("/conversations/summary"), "$.waiting");
        return count.longValue();
    }

    private UUID newConversation(String phone) {
        return conversation(clients, store, jdbc, phone, null);
    }

    private void inbound(UUID conversationId, String waMessageId, Instant at) {
        store.addInbound(conversationId, waMessageId, "Здравствуйте", at);
        store.touchInbound(conversationId, at);
    }
}
