package com.massagedesk.api.messaging;

import com.massagedesk.api.settings.Settings;
import com.massagedesk.api.settings.SettingsService;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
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

    ConversationService(ConversationDirectory directory, SettingsService settings) {
        this.directory = directory;
        this.settings = settings;
    }

    @Transactional(readOnly = true)
    List<ConversationView> list(int limit, int offset) {
        Settings current = settings.current();
        return directory.page(current.isBotEnabled(), limit, offset)
                .stream()
                .map(row -> new ConversationView(row, current.getTimeZone()))
                .toList();
    }

    @Transactional(readOnly = true)
    ConversationView get(UUID id) {
        Settings current = settings.current();
        return directory.byId(id, current.isBotEnabled())
                .map(row -> new ConversationView(row, current.getTimeZone()))
                .orElseThrow(() -> new ConversationException(
                        ConversationException.Reason.CONVERSATION_NOT_FOUND, "conversation not found"));
    }

    @Transactional(readOnly = true)
    long waitingCount() {
        return directory.waitingCount(settings.current().isBotEnabled());
    }
}
