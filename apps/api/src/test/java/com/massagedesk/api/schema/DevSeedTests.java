package com.massagedesk.api.schema;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.context.ActiveProfiles;

import javax.sql.DataSource;
import java.util.List;
import java.util.UUID;

/**
 * The "seed" profile adds placeholder working hours, and only once. It adds no services of its own:
 * the catalogue is the default services from migration V8.
 */
@SpringBootTest
@ActiveProfiles("seed")
@Import(TestcontainersConfiguration.class)
class DevSeedTests {

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private DataSource dataSource;

    @Test
    void seedLoadsWorkingHoursAndKeepsTheDefaultServices() {
        assertThat(count("services")).isEqualTo(3);
        assertThat(serviceIds()).containsExactlyInAnyOrderElementsOf(DefaultServices.IDS);
        assertThat(count("working_hours")).isEqualTo(12);
    }

    @Test
    void runningTheSeedAgainDoesNotDuplicateRows() {
        new ResourceDatabasePopulator(new ClassPathResource("db/seed-dev/R__dev_seed.sql")).execute(dataSource);

        assertThat(count("services")).isEqualTo(3);
        assertThat(serviceIds()).containsExactlyInAnyOrderElementsOf(DefaultServices.IDS);
        assertThat(count("working_hours")).isEqualTo(12);
    }

    private List<UUID> serviceIds() {
        return jdbc.queryForList("select id from services", UUID.class);
    }

    private int count(String table) {
        return jdbc.queryForObject("select count(*) from " + table, Integer.class);
    }
}
