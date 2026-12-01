package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/** Runs the overview outside a test transaction, so the service opens its own read-only snapshot. */
@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
class StatsServiceSnapshotTests {

    @Autowired
    private StatsService service;

    @Test
    void overviewOpensItsOwnRepeatableReadTransaction() {
        StatsService.OverviewView view = service.overview(StatsPeriod.WEEK, StatsFixture.EMPTY_WEEK);

        assertThat(view.currentTotals().appointments()).isZero();
        assertThat(view.days()).hasSize(7);
    }
}
