package com.massagedesk.api.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.massagedesk.api.ai.AiCallException.Reason;
import com.massagedesk.api.ai.AiMessage.Role;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

@Timeout(10)
class AiClientTimeoutTests {

    private static final AiProperties PROPS = new AiProperties(
            "https://model.test/v1/chat",
            "test-model",
            "test-key",
            Duration.ofSeconds(2),
            Duration.ofMillis(300));
    private static final List<AiMessage> MESSAGES =
            List.of(new AiMessage(Role.USER, "Есть время в пятницу?"));
    private static final byte[] REPLY =
            "{\"choices\":[{\"message\":{\"content\":\"Да\"}}]}".getBytes(StandardCharsets.UTF_8);

    private final CountDownLatch release = new CountDownLatch(1);
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private HttpServer server;

    @BeforeEach
    void startServer() throws IOException {
        server = HttpServer.create(
                new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.setExecutor(executor);
        server.start();
    }

    @AfterEach
    void stopServer() {
        release.countDown();
        server.stop(0);
        executor.shutdownNow();
    }

    @Test
    void returnsTheReply() {
        handle("/", exchange -> {
            exchange.sendResponseHeaders(200, REPLY.length);
            exchange.getResponseBody().write(REPLY);
            exchange.close();
        });

        assertThat(client().complete(MESSAGES).text()).isEqualTo("Да");
    }

    @Test
    void silentServerIsATimeout() {
        handle("/", this::stall);

        assertThat(failure().reason()).isEqualTo(Reason.TIMEOUT);
    }

    @Test
    void stalledBodyOfKnownLengthIsATimeout() {
        handle("/", exchange -> {
            exchange.sendResponseHeaders(200, REPLY.length);
            sendHalfAndStall(exchange);
        });

        assertThat(failure().reason()).isEqualTo(Reason.TIMEOUT);
    }

    @Test
    void stalledChunkedBodyIsATimeout() {
        handle("/", exchange -> {
            exchange.sendResponseHeaders(200, 0);
            sendHalfAndStall(exchange);
        });

        assertThat(failure().reason()).isEqualTo(Reason.TIMEOUT);
    }

    @Test
    void closedPortIsUnavailable() {
        AiClient client = client();
        server.stop(0);

        AiCallException failure = catchThrowableOfType(
                AiCallException.class, () -> client.complete(MESSAGES));

        assertThat(failure.reason()).isEqualTo(Reason.UNAVAILABLE);
    }

    @Test
    void redirectIsNotFollowed() {
        AtomicInteger redirected = new AtomicInteger();
        handle("/", exchange -> {
            exchange.getResponseHeaders().add("Location", "/other");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        handle("/other", exchange -> {
            redirected.incrementAndGet();
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });

        AiCallException failure = failure();

        assertThat(failure.reason()).isEqualTo(Reason.INVALID_RESPONSE);
        assertThat(failure.httpStatus()).isEqualTo(302);
        assertThat(redirected).hasValue(0);
    }

    @Test
    void contextHasOneDisabledClientWithoutSettings() {
        new ApplicationContextRunner()
                .withBean(JsonMapper.class, () -> JsonMapper.builder().build())
                .withUserConfiguration(AiConfig.class)
                .run(context -> {
                    assertThat(context).hasSingleBean(AiClient.class);
                    assertThat(context.getBean(AiClient.class).configured()).isFalse();
                });
    }

    private void handle(String path, HttpHandler handler) {
        server.createContext(path, exchange -> {
            exchange.getRequestBody().readAllBytes();
            handler.handle(exchange);
        });
    }

    private void sendHalfAndStall(HttpExchange exchange) throws IOException {
        exchange.getResponseBody().write(REPLY, 0, REPLY.length / 2);
        exchange.getResponseBody().flush();
        stall(exchange);
    }

    private void stall(HttpExchange exchange) {
        try {
            release.await();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            exchange.close();
        }
    }

    /** Settings keep the https address; only the factory sends the request to the local server. */
    private AiClient client() {
        URI local = URI.create("http://"
                + server.getAddress().getHostString() + ":" + server.getAddress().getPort() + "/");
        var factory = AiConfig.requestFactory(PROPS);
        RestClient.Builder builder = RestClient.builder()
                .requestFactory((uri, method) -> factory.createRequest(local, method));
        return new AiClient(builder, PROPS, JsonMapper.builder().build());
    }

    private AiCallException failure() {
        AiClient client = client();
        return catchThrowableOfType(AiCallException.class, () -> client.complete(MESSAGES));
    }
}
