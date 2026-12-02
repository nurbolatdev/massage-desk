package com.massagedesk.api.stats;

import static org.assertj.core.api.Assertions.assertThat;

import com.massagedesk.api.TestcontainersConfiguration;
import com.massagedesk.api.schedule.FixedClockConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/** Runs activity statistics outside a test transaction, so the service opens its own read-only snapshot. */
@SpringBootTest
@Import({TestcontainersConfiguration.class, FixedClockConfiguration.class})
class StatsActivityServiceSnapshotTests {

    @Autowired
    private StatsActivityService service;

    @Test
    void activityOpensItsOwnRepeatableReadTransaction() {
        StatsActivityService.ActivityView view = service.activity(StatsPeriod.WEEK, StatsFixture.EMPTY_WEEK);

        assertThat(view.busyHours()).hasSize(7);
        assertThat(view.firstResponseSeconds()).isNull();
        assertThat(view.previousFirstResponseSeconds()).isNull();
        assertThat(view.funnel()).isEqualTo(new StatsFunnelQueries.Funnel(0, 0, 0, 0));
    }
}
