package com.massagedesk.api.schema;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** Migration V9 numbers the existing messages by time and numbers new ones by arrival. */
class MessageOrderMigrationTests {

    private static final PostgreSQLContainer POSTGRES =
            new PostgreSQLContainer(DockerImageName.parse("postgres:17-alpine"))
                    .withTmpFs(Map.of("/var/lib/postgresql/data", "rw"));
    private static final AtomicInteger DATABASES = new AtomicInteger();

    @BeforeAll
    static void startContainer() {
        POSTGRES.start();
    }

    @AfterAll
    static void stopContainer() {
        POSTGRES.stop();
    }

    @Test
    void existingMessagesAreNumberedByTimeAndNewOnesFollow() {
        DriverManagerDataSource dataSource = freshDatabase();
        flyway(dataSource, "8").migrate();
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        UUID conversation = newConversation(jdbc);
        message(jdbc, conversation, "third", "2026-03-03T10:00:00Z");
        message(jdbc, conversation, "first", "2026-03-01T10:00:00Z");
        message(jdbc, conversation, "second", "2026-03-02T10:00:00Z");

        flyway(dataSource).migrate();

        assertThat(bodiesBySeq(jdbc)).containsExactly("first", "second", "third");

        message(jdbc, conversation, "late", "2026-02-01T10:00:00Z");

        assertThat(bodiesBySeq(jdbc)).containsExactly("first", "second", "third", "late");
    }

    @Test
    void emptyTableIsMigratedAndAcceptsMessages() {
        DriverManagerDataSource dataSource = freshDatabase();
        flyway(dataSource).migrate();
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        UUID conversation = newConversation(jdbc);

        message(jdbc, conversation, "one", "2026-03-02T10:00:00Z");
        message(jdbc, conversation, "two", "2026-03-01T10:00:00Z");

        assertThat(bodiesBySeq(jdbc)).containsExactly("one", "two");
    }

    private static UUID newConversation(JdbcTemplate jdbc) {
        UUID clientId = jdbc.queryForObject(
                "insert into clients (phone) values ('+998900001900') returning id", UUID.class);
        return jdbc.queryForObject(
                "insert into conversations (client_id) values (?) returning id", UUID.class, clientId);
    }

    private static void message(JdbcTemplate jdbc, UUID conversationId, String body, String at) {
        jdbc.update("""
                insert into messages (conversation_id, direction, author, body, created_at)
                values (?, 'in', 'client', ?, cast(? as timestamptz))""",
                conversationId, body, at);
    }

    private static List<String> bodiesBySeq(JdbcTemplate jdbc) {
        return jdbc.queryForList("select body from messages order by seq", String.class);
    }

    private static Flyway flyway(DriverManagerDataSource dataSource) {
        return Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .load();
    }

    private static Flyway flyway(DriverManagerDataSource dataSource, String target) {
        return Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .target(target)
                .load();
    }

    private static DriverManagerDataSource freshDatabase() {
        String name = "message_order_test_" + DATABASES.incrementAndGet();
        DriverManagerDataSource admin = new DriverManagerDataSource(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        new JdbcTemplate(admin).execute("create database " + name);
        String url = POSTGRES.getJdbcUrl().replace("/" + POSTGRES.getDatabaseName(), "/" + name);
        return new DriverManagerDataSource(url, POSTGRES.getUsername(), POSTGRES.getPassword());
    }
}
