package com.massagedesk.api.push;

import java.time.Duration;
import java.util.Objects;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.stereotype.Component;

/**
 * Bounded single-worker FIFO queue for outgoing push notification tasks.
 *
 * <p>Runs tasks sequentially on one daemon thread ({@code push-notifications}) with at most 100
 * waiting tasks, dropping new tasks when full or stopped so callers never block or fail. Every task
 * runs inside a {@code RuntimeException} guard so a failing task never stops the worker, and logs
 * only the exception class name (never task content or personal data). Stops with the application
 * context via {@link DisposableBean#destroy()}.
 */
@Component
class PushQueue implements DisposableBean {

    static final int CAPACITY = 100;
    static final Duration SHUTDOWN_WAIT = Duration.ofSeconds(10);

    private static final Logger log = LoggerFactory.getLogger(PushQueue.class);

    private final ThreadPoolExecutor executor;
    private final Duration shutdownWait;

    PushQueue() {
        this(CAPACITY, SHUTDOWN_WAIT);
    }

    PushQueue(int capacity, Duration shutdownWait) {
        if (capacity < 1) {
            throw new IllegalArgumentException("capacity must be at least 1");
        }
        if (shutdownWait == null || shutdownWait.isZero() || shutdownWait.isNegative()) {
            throw new IllegalArgumentException("shutdownWait must be positive");
        }
        ThreadFactory threadFactory =
                Thread.ofPlatform().name("push-notifications").daemon(true).factory();
        this.executor = new ThreadPoolExecutor(
                1,
                1,
                0L,
                TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(capacity),
                threadFactory,
                new ThreadPoolExecutor.AbortPolicy());
        this.shutdownWait = shutdownWait;
    }

    void submit(Runnable task) {
        Objects.requireNonNull(task, "task");
        Runnable wrapped = () -> {
            try {
                task.run();
            } catch (RuntimeException e) {
                log.warn("push task failed: {}", e.getClass().getName());
            }
        };
        try {
            executor.execute(wrapped);
        } catch (RejectedExecutionException e) {
            if (executor.isShutdown()) {
                log.warn("push queue stopped, notification dropped");
            } else {
                log.warn("push queue full, notification dropped");
            }
        }
    }

    @Override
    public void destroy() {
        executor.shutdown();
        try {
            if (!executor.awaitTermination(shutdownWait.toNanos(), TimeUnit.NANOSECONDS)) {
                log.warn("push queue did not stop in time");
                executor.shutdownNow();
            }
        } catch (InterruptedException e) {
            executor.shutdownNow();
            Thread.currentThread().interrupt();
        }
    }
}
