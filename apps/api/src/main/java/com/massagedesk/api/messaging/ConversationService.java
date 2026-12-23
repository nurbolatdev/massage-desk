package com.massagedesk.api.messaging;

import com.massagedesk.api.events.DomainEventRecorder;
import com.massagedesk.api.events.DomainEventType;
import com.massagedesk.api.events.EventActor;
import com.massagedesk.api.settings.Settings;
import com.massagedesk.api.settings.SettingsService;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Conversations as the master's app sees them. */
@Service
class ConversationService {

    /** A conversation together with the master's time zone. */
    record ConversationView(ConversationDirectory.Row row, ZoneId zone) {
    }

    private final ConversationDirectory directory;

    private final SettingsService settings;

    private final ConversationStore store;

    private final DomainEventRecorder recorder;

    ConversationService(ConversationDirectory directory, SettingsService settings, ConversationStore store,
            DomainEventRecorder recorder) {
        this.directory = directory;
        this.settings = settings;
        this.store = store;
        this.recorder = recorder;
    }

    @Transactional(readOnly = true)
    List<ConversationView> list(@Nullable Boolean waiting, @Nullable Boolean humanMode, int limit, int offset) {
        Settings current = settings.current();
        return directory.page(current.isBotEnabled(), waiting, humanMode, limit, offset)
                .stream()
                .map(row -> new ConversationView(row, current.getTimeZone()))
                .toList();
    }

    @Transactional(readOnly = true)
    ConversationView get(UUID id) {
        Settings current = settings.current();
        return directory.byId(id, current.isBotEnabled())
                .map(row -> new ConversationView(row, current.getTimeZone()))
                .orElseThrow(ConversationService::notFound);
    }

    /** Repeating the current mode succeeds and writes no event. */
    @Transactional
    ConversationView changeHumanMode(UUID id, boolean humanMode, EventActor actor) {
        boolean previous = store.lockHumanMode(id).orElseThrow(ConversationService::notFound);
        store.changeHumanMode(id, humanMode);
        if (previous != humanMode) {
            recorder.record(DomainEventType.CONVERSATION_MODE_CHANGED, id, actor, Map.of("human_mode", humanMode));
        }
        return get(id);
    }

    /** After a reply by the master; writes an event only if the bot was answering before. */
    @Transactional
    void takeOver(UUID id, EventActor actor) {
        boolean previous = store.lockHumanMode(id).orElseThrow(ConversationService::notFound);
        store.takeOver(id);
        if (!previous) {
            recorder.record(DomainEventType.CONVERSATION_MODE_CHANGED, id, actor, Map.of("human_mode", true));
        }
    }

    @Transactional(readOnly = true)
    long waitingCount() {
        return directory.waitingCount(settings.current().isBotEnabled());
    }

    private static ConversationException notFound() {
        return new ConversationException(
                ConversationException.Reason.CONVERSATION_NOT_FOUND, "conversation not found");
    }
}
