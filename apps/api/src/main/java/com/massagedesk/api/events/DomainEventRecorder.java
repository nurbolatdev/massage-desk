package com.massagedesk.api.events;

import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * Writes domain events. Joins the caller's transaction and refuses to run without one, so the event
 * is committed or rolled back together with the change it describes.
 *
 * <p>Payload conventions: snake_case keys, times as ISO-8601 strings, no personal data.
 *
 * <p>Also publishes {@link DomainEventRecorded} in-process right after saving, inside the same
 * transaction. Listeners with side effects must use
 * {@code @TransactionalEventListener(phase = AFTER_COMMIT)} so they see only committed changes and
 * cannot fail them.
 *
 * <p>The returned event has its id; {@code createdAt} is filled in only after the persistence context
 * is flushed.
 */
@Service
public class DomainEventRecorder {

    private final DomainEventRepository repository;
    private final JsonMapper jsonMapper;
    private final ApplicationEventPublisher events;

    public DomainEventRecorder(
            DomainEventRepository repository,
            JsonMapper jsonMapper,
            ApplicationEventPublisher events) {
        this.repository = Objects.requireNonNull(repository, "repository");
        this.jsonMapper = Objects.requireNonNull(jsonMapper, "jsonMapper");
        this.events = Objects.requireNonNull(events, "events");
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public DomainEvent record(DomainEventType type, UUID entityId, EventActor actor, Map<String, ?> payload) {
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(entityId, "entityId");
        return save(type, entityId, actor, payload);
    }

    /** Records an event that is not about a single entity: {@code entity_id} is stored as null. */
    @Transactional(propagation = Propagation.MANDATORY)
    public DomainEvent record(DomainEventType type, EventActor actor, Map<String, ?> payload) {
        return save(type, null, actor, payload);
    }

    private DomainEvent save(DomainEventType type, UUID entityId, EventActor actor, Map<String, ?> payload) {
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(actor, "actor");
        Objects.requireNonNull(payload, "payload");
        String json = jsonMapper.writeValueAsString(payload);
        DomainEvent saved = repository.save(new DomainEvent(type, entityId, actor, json));
        events.publishEvent(new DomainEventRecorded(type, entityId, actor));
        return saved;
    }
}
