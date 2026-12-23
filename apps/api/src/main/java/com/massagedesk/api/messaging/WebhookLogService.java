package com.massagedesk.api.messaging;

import com.massagedesk.api.settings.SettingsService;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The webhook log as the admin reads it. */
@Service
class WebhookLogService {

    /** A delivery together with the master's time zone. */
    record DeliveryView(WebhookLogDirectory.Row row, ZoneId zone) {
    }

    private final WebhookLogDirectory directory;

    private final SettingsService settings;

    WebhookLogService(WebhookLogDirectory directory, SettingsService settings) {
        this.directory = directory;
        this.settings = settings;
    }

    @Transactional(readOnly = true)
    List<DeliveryView> list(@Nullable String status, @Nullable UUID before, int limit) {
        ZoneId zone = settings.current().getTimeZone();
        return directory.page(status, before, limit)
                .stream()
                .map(row -> new DeliveryView(row, zone))
                .toList();
    }
}
