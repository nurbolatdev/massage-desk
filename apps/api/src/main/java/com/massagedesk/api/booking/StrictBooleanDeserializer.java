package com.massagedesk.api.booking;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.deser.std.StdDeserializer;

/** Accepts only JSON {@code true} and {@code false}: a number or a string must not send a message. */
class StrictBooleanDeserializer extends StdDeserializer<Boolean> {

    StrictBooleanDeserializer() {
        super(Boolean.class);
    }

    @Override
    public Boolean deserialize(JsonParser parser, DeserializationContext context) {
        if (parser.hasToken(JsonToken.VALUE_TRUE)) {
            return Boolean.TRUE;
        }
        if (parser.hasToken(JsonToken.VALUE_FALSE)) {
            return Boolean.FALSE;
        }
        return context.reportInputMismatch(Boolean.class, "expected true or false");
    }
}
