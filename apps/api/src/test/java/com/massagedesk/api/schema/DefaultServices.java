package com.massagedesk.api.schema;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * The default services come from migration {@code V8}. Tests that need an exact
 * catalogue remove them first.
 */
public final class DefaultServices {

    public static final List<UUID> IDS = List.of(
            UUID.fromString("00000000-0000-4000-8000-000000000001"),
            UUID.fromString("00000000-0000-4000-8000-000000000002"),
            UUID.fromString("00000000-0000-4000-8000-000000000003"));

    private DefaultServices() {
    }

    public static void remove(JdbcTemplate jdbc) {
        jdbc.update("delete from services where id in (?, ?, ?)", IDS.toArray());
    }
}
