package com.massagedesk.api.push;

import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.assertj.core.api.Assertions.assertThatNullPointerException;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

@ExtendWith(OutputCaptureExtension.class)
class PushQueueTests {

    private PushQueue queue;

    @BeforeEach
    void setUp() {
        queue = new PushQueue();
    }

    @AfterEach
    void tearDown() {
        if (queue != null) {
            queue.destroy();
        }
    }

    @Test
    void tasksRunInSubmitOrderOnSingleDaemonWorkerThread() throws InterruptedException {
        Thread caller = Thread.currentThread();
        CountDownLatch gate = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(3);
        List<Integer> order = new CopyOnWriteArrayList<>();
        List<Thread> threads = new CopyOnWriteArrayList<>();
        List<String> names = new CopyOnWriteArrayList<>();
        List<Boolean> daemons = new CopyOnWriteArrayList<>();

        try {
            queue.submit(() -> {
                awaitLatch(gate);
                recordWorker(1, order, threads, names, daemons);
                done.countDown();
            });
            queue.submit(() -> {
                recordWorker(2, order, threads, names, daemons);
                done.countDown();
            });
            queue.submit(() -> {
                recordWorker(3, order, threads, names, daemons);
                done.countDown();
            });
        } finally {
            gate.countDown();
        }

        assertThat(done.await(5, SECONDS)).isTrue();
        assertThat(order).containsExactly(1, 2, 3);
        assertThat(threads).hasSize(3).doesNotContain(caller);
        assertThat(threads.stream().distinct().count()).isEqualTo(1);
        assertThat(names).containsOnly("push-notifications");
        assertThat(daemons).containsOnly(true);
    }

    @Test
    void failingTaskLogsExceptionClassOnlyAndNextTaskStillRuns(CapturedOutput output)
            throws InterruptedException {
        CountDownLatch done = new CountDownLatch(1);

        queue.submit(() -> {
            throw new IllegalStateException("Айдар +998900000000");
        });
        queue.submit(done::countDown);

        assertThat(done.await(5, SECONDS)).isTrue();
        assertThat(output.getOut())
                .contains("push task failed: java.lang.IllegalStateException")
                .doesNotContain("Айдар")
                .doesNotContain("+998900000000");
    }

    @Test
    void dropsTaskWhenQueueIsFullAndRunsQueuedTasksInOrder(CapturedOutput output)
            throws InterruptedException {
        PushQueue singleSlotQueue = new PushQueue(1, Duration.ofSeconds(5));
        CountDownLatch firstStarted = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        CountDownLatch firstTwoDone = new CountDownLatch(2);
        List<Integer> executed = new CopyOnWriteArrayList<>();

        try {
            singleSlotQueue.submit(() -> {
                firstStarted.countDown();
                awaitLatch(releaseFirst);
                executed.add(1);
                firstTwoDone.countDown();
            });
            assertThat(firstStarted.await(5, SECONDS)).isTrue();

            singleSlotQueue.submit(() -> {
                executed.add(2);
                firstTwoDone.countDown();
            });
            assertThatNoException()
                    .isThrownBy(() -> singleSlotQueue.submit(() -> executed.add(3)));

            assertThat(output.getOut()).contains("push queue full, notification dropped");
        } finally {
            releaseFirst.countDown();
            assertThat(firstTwoDone.await(5, SECONDS)).isTrue();
            singleSlotQueue.destroy();
        }

        assertThat(executed).containsExactly(1, 2);
    }

    @Test
    void destroyRunsAlreadyQueuedTasksBeforeReturning() {
        CountDownLatch bothSubmitted = new CountDownLatch(1);
        List<Integer> executed = new CopyOnWriteArrayList<>();

        try {
            queue.submit(() -> {
                awaitLatch(bothSubmitted);
                executed.add(1);
            });
            queue.submit(() -> executed.add(2));
        } finally {
            bothSubmitted.countDown();
        }

        queue.destroy();

        assertThat(executed).containsExactly(1, 2);
    }

    @Test
    void destroyInterruptsTaskBlockedLongerThanShutdownWait(CapturedOutput output)
            throws InterruptedException {
        PushQueue shortWaitQueue = new PushQueue(10, Duration.ofMillis(200));
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch neverReleased = new CountDownLatch(1);
        CountDownLatch interrupted = new CountDownLatch(1);

        try {
            shortWaitQueue.submit(() -> {
                started.countDown();
                try {
                    neverReleased.await(10, SECONDS);
                } catch (InterruptedException e) {
                    interrupted.countDown();
                    Thread.currentThread().interrupt();
                }
            });
            assertThat(started.await(5, SECONDS)).isTrue();

            long startNanos = System.nanoTime();
            shortWaitQueue.destroy();
            Duration elapsed = Duration.ofNanos(System.nanoTime() - startNanos);

            assertThat(elapsed).isLessThan(Duration.ofSeconds(1));
            assertThat(interrupted.await(5, SECONDS)).isTrue();
            assertThat(output.getOut()).contains("push queue did not stop in time");
        } finally {
            neverReleased.countDown();
            shortWaitQueue.destroy();
        }
    }

    @Test
    void submitAfterDestroyDropsTaskWithoutException(CapturedOutput output) {
        AtomicBoolean ran = new AtomicBoolean(false);
        queue.destroy();

        assertThatNoException().isThrownBy(() -> queue.submit(() -> ran.set(true)));

        assertThat(ran.get()).isFalse();
        assertThat(output.getOut()).contains("push queue stopped, notification dropped");
    }

    @Test
    void rejectsNullTaskAndInvalidConstructorArguments() {
        assertThatNullPointerException().isThrownBy(() -> queue.submit(null));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new PushQueue(0, Duration.ofSeconds(1)));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new PushQueue(-1, Duration.ofSeconds(1)));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new PushQueue(1, Duration.ZERO));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new PushQueue(1, Duration.ofMillis(-1)));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new PushQueue(1, null));
    }

    private static void recordWorker(
            int index,
            List<Integer> order,
            List<Thread> threads,
            List<String> names,
            List<Boolean> daemons) {
        Thread current = Thread.currentThread();
        order.add(index);
        threads.add(current);
        names.add(current.getName());
        daemons.add(current.isDaemon());
    }

    private static void awaitLatch(CountDownLatch latch) {
        try {
            assertThat(latch.await(5, SECONDS)).isTrue();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("interrupted waiting for latch", e);
        }
    }
}
