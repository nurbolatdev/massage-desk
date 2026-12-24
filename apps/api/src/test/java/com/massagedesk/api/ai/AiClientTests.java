package com.massagedesk.api.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.springframework.http.HttpHeaders.ACCEPT;
import static org.springframework.http.HttpHeaders.AUTHORIZATION;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.http.MediaType.APPLICATION_JSON_VALUE;
import static org.springframework.http.MediaType.TEXT_PLAIN;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withRawStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.massagedesk.api.ai.AiCallException.Reason;
import com.massagedesk.api.ai.AiMessage.Role;
import java.io.IOException;
import java.net.ConnectException;
import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.http.client.MockClientHttpRequest;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

class AiClientTests {

    private static final String URL = "https://model.test/v1/chat";
    private static final String KEY = "test-key";
    private static final String CLIENT_TEXT = "Хочу записаться на завтра";
    private static final List<AiMessage> MESSAGES = List.of(new AiMessage(Role.USER, CLIENT_TEXT));

    private final JsonMapper json = JsonMapper.builder().build();
    private MockRestServiceServer server;
    private AiClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        client = new AiClient(builder, props(KEY), json);
    }

    @Test
    void sendsTheConversationAndReturnsTextWithTokens() {
        server.expect(requestTo(URL))
                .andExpect(method(POST))
                .andExpect(header(AUTHORIZATION, "Bearer test-key"))
                .andExpect(header(ACCEPT, APPLICATION_JSON_VALUE))
                .andExpect(content().contentType(APPLICATION_JSON))
                .andExpect(request -> {
                    byte[] body = ((MockClientHttpRequest) request).getBodyAsBytes();
                    assertThat(json.readTree(body)).isEqualTo(json.readTree("""
                            {
                              "model": "test-model",
                              "messages": [
                                {"role": "system", "content": "Отвечай коротко"},
                                {"role": "user", "content": "Есть время в пятницу?"},
                                {"role": "assistant", "content": "Да, в 14:00"}
                              ]
                            }
                            """));
                })
                .andRespond(withSuccess("""
                        {
                          "choices": [{"message": {"role": "assistant", "content": "Записать вас?"}}],
                          "usage": {"prompt_tokens": 42, "completion_tokens": 7}
                        }
                        """, APPLICATION_JSON));

        AiReply reply = client.complete(List.of(
                new AiMessage(Role.SYSTEM, "Отвечай коротко"),
                new AiMessage(Role.USER, "Есть время в пятницу?"),
                new AiMessage(Role.ASSISTANT, "Да, в 14:00")));

        assertThat(reply).isEqualTo(new AiReply("Записать вас?", 42, 7));
        server.verify();
    }

    @ParameterizedTest
    @ValueSource(strings = {APPLICATION_JSON_VALUE, "text/plain"})
    void readsCyrillicWhenTheResponseHasNoCharset(String contentType) {
        byte[] body = "{\"choices\":[{\"message\":{\"content\":\"Здравствуйте\"}}]}"
                .getBytes(StandardCharsets.UTF_8);
        server.expect(requestTo(URL)).andRespond(withSuccess(
                body, contentType.equals("text/plain") ? TEXT_PLAIN : APPLICATION_JSON));

        assertThat(client.complete(MESSAGES).text()).isEqualTo("Здравствуйте");
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "",
        ",\"usage\":null",
        ",\"usage\":{}",
        ",\"usage\":{\"prompt_tokens\":-1,\"completion_tokens\":-5}",
        ",\"usage\":{\"prompt_tokens\":\"12\",\"completion_tokens\":1.5}",
        ",\"usage\":{\"prompt_tokens\":3000000000,\"completion_tokens\":null}"
    })
    void leavesTokensEmptyWhenThereIsNoUsableCount(String usage) {
        server.expect(requestTo(URL)).andRespond(withSuccess(
                "{\"choices\":[{\"message\":{\"content\":\"ok\"}}]" + usage + "}", APPLICATION_JSON));

        assertThat(client.complete(MESSAGES)).isEqualTo(new AiReply("ok", null, null));
    }

    @ParameterizedTest
    @CsvSource({
        "401, UNAUTHORIZED",
        "403, UNAUTHORIZED",
        "429, RATE_LIMITED",
        "500, UNAVAILABLE",
        "503, UNAVAILABLE",
        "400, REJECTED",
        "404, REJECTED"
    })
    void classifiesErrorStatusesWithoutKeepingTheBody(int status, Reason reason) {
        server.expect(requestTo(URL)).andRespond(withRawStatus(status)
                .contentType(APPLICATION_JSON)
                .body("{\"error\":\"" + CLIENT_TEXT + " " + KEY + "\"}"));

        AiCallException failure = failure();

        assertThat(failure.reason()).isEqualTo(reason);
        assertThat(failure.httpStatus()).isEqualTo(status);
        assertThat(failure).hasMessage("AI call failed: " + reason + " (HTTP " + status + ")");
        assertNoSensitiveData(failure);
    }

    static Stream<Arguments> transportErrors() {
        return Stream.of(
                Arguments.of(new HttpTimeoutException("timed out"), Reason.TIMEOUT),
                Arguments.of(new SocketTimeoutException("timed out"), Reason.TIMEOUT),
                Arguments.of(new ConnectException("refused"), Reason.UNAVAILABLE));
    }

    @ParameterizedTest
    @MethodSource("transportErrors")
    void classifiesTransportErrors(IOException error, Reason reason) {
        server.expect(requestTo(URL)).andRespond(withException(error));

        AiCallException failure = failure();

        assertThat(failure.reason()).isEqualTo(reason);
        assertThat(failure.httpStatus()).isZero();
        assertNoSensitiveData(failure);
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "",
        "test-key Хочу записаться на завтра",
        "{}",
        "{\"choices\":[]}",
        "{\"choices\":[{\"message\":{\"content\":null}}]}",
        "{\"choices\":[{\"message\":{\"content\":\"   \"}}]}",
        "{\"choices\":[{\"message\":{\"content\":[\"text\"]}}]}"
    })
    void rejectsResponsesWithoutText(String body) {
        server.expect(requestTo(URL)).andRespond(withSuccess(body, APPLICATION_JSON));

        AiCallException failure = failure();

        assertThat(failure.reason()).isEqualTo(Reason.INVALID_RESPONSE);
        assertThat(failure.httpStatus()).isEqualTo(200);
        assertNoSensitiveData(failure);
    }

    @Test
    void makesNoRequestWhenNotConfigured() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer silent = MockRestServiceServer.bindTo(builder).build();
        AiClient unconfigured = new AiClient(builder, props(""), json);

        assertThat(unconfigured.configured()).isFalse();
        assertThatThrownBy(() -> unconfigured.complete(MESSAGES))
                .isInstanceOfSatisfying(AiCallException.class, failure -> {
                    assertThat(failure.reason()).isEqualTo(Reason.NOT_CONFIGURED);
                    assertThat(failure.httpStatus()).isZero();
                });
        silent.verify();
    }

    @Test
    void refusesAnEmptyConversationAndEmptyContent() {
        assertThatThrownBy(() -> client.complete(List.of()))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new AiMessage(Role.USER, "  "))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("message content must not be empty");
        server.verify();
    }

    @Test
    void keepsMessageTextOutOfStringRepresentations() {
        assertThat(new AiMessage(Role.USER, CLIENT_TEXT))
                .hasToString("AiMessage[role=USER, content=<hidden>]");
        assertThat(new AiReply(CLIENT_TEXT, 42, 7))
                .hasToString("AiReply[text=<hidden>, inputTokens=42, outputTokens=7]");
    }

    private AiCallException failure() {
        return catchThrowableOfType(AiCallException.class, () -> client.complete(MESSAGES));
    }

    private static void assertNoSensitiveData(Throwable failure) {
        for (Throwable current = failure; current != null; current = current.getCause()) {
            assertThat(String.valueOf(current.getMessage())).doesNotContain(KEY, CLIENT_TEXT);
        }
    }

    private static AiProperties props(String key) {
        return new AiProperties(URL, "test-model", key, null, null);
    }
}
