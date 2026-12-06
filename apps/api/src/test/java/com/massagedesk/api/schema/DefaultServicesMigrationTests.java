package com.massagedesk.api.schema;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** Migration V8 gives an empty catalogue three default services and never touches a filled one. */
class DefaultServicesMigrationTests {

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
    void emptyCatalogueGetsTheThreeDefaults() {
        DriverManagerDataSource dataSource = freshDatabase();
        flyway(dataSource).migrate();

        List<Map<String, Object>> rows = new JdbcTemplate(dataSource).queryForList(
                "select id, name, duration_min, price, sort_order, active from services order by sort_order");

        assertThat(rows).hasSize(3);
        assertRow(rows.get(0), DefaultServices.IDS.get(0), "Классический массаж", 60, "8000.00", 1);
        assertRow(rows.get(1), DefaultServices.IDS.get(1), "Массаж спины", 30, "5000.00", 2);
        assertRow(rows.get(2), DefaultServices.IDS.get(2), "Массаж всего тела", 90, "12000.00", 3);
    }

    @Test
    void existingServiceLeavesCatalogueUnchanged() {
        assertOwnServiceStaysAlone(true);
    }

    @Test
    void hiddenServiceAlsoCountsAsExisting() {
        assertOwnServiceStaysAlone(false);
    }

    @Test
    void runningTheMigrationAgainAddsNothing() {
        DriverManagerDataSource dataSource = freshDatabase();
        flyway(dataSource).migrate();

        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V8__default_services.sql"))
                .execute(dataSource);

        List<UUID> ids = new JdbcTemplate(dataSource)
                .queryForList("select id from services order by sort_order", UUID.class);
        assertThat(ids).containsExactlyElementsOf(DefaultServices.IDS);
    }

    private void assertOwnServiceStaysAlone(boolean active) {
        DriverManagerDataSource dataSource = freshDatabase();
        flyway(dataSource, "7").migrate();
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.update(
                "insert into services (name, duration_min, price, active) values ('Свой массаж', 45, 7000, ?)",
                active);

        flyway(dataSource).migrate();

        List<Map<String, Object>> rows =
                jdbc.queryForList("select name, duration_min, price, active from services");
        assertThat(rows).hasSize(1);
        Map<String, Object> row = rows.get(0);
        assertThat(row.get("name")).isEqualTo("Свой массаж");
        assertThat(row.get("duration_min")).isEqualTo(45);
        assertThat((BigDecimal) row.get("price")).isEqualByComparingTo("7000");
        assertThat(row.get("active")).isEqualTo(active);
        assertThat(jdbc.queryForObject(
                        "select success from flyway_schema_history where version = '8'", Boolean.class))
                .isTrue();
    }

    private static void assertRow(
            Map<String, Object> row, UUID id, String name, int duration, String price, int sortOrder) {
        assertThat(row.get("id")).isEqualTo(id);
        assertThat(row.get("name")).isEqualTo(name);
        assertThat(row.get("duration_min")).isEqualTo(duration);
        assertThat((BigDecimal) row.get("price")).isEqualByComparingTo(price);
        assertThat(row.get("sort_order")).isEqualTo(sortOrder);
        assertThat(row.get("active")).isEqualTo(true);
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
        String name = "migration_test_" + DATABASES.incrementAndGet();
        DriverManagerDataSource admin = new DriverManagerDataSource(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        new JdbcTemplate(admin).execute("create database " + name);
        String url = POSTGRES.getJdbcUrl().replace("/" + POSTGRES.getDatabaseName(), "/" + name);
        return new DriverManagerDataSource(url, POSTGRES.getUsername(), POSTGRES.getPassword());
    }
}
