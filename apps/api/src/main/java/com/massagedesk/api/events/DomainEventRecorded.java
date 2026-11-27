package com.massagedesk.api.events;

import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Published in-process right after a {@link DomainEvent} row is written, inside the writer's
 * transaction.
 *
 * <p>Carries no payload so no personal data travels in memory and readers load fresh state.
 * Listeners with side effects must use {@code @TransactionalEventListener(phase = AFTER_COMMIT)} so
 * they see only committed changes and cannot fail them.
 */
public record DomainEventRecorded(
        DomainEventType type,
        @Nullable UUID entityId,
        EventActor actor) {

    public DomainEventRecorded {
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(actor, "actor");
    }
}
