package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Ticket category. Serialised in lowercase, as the frontend expects. */
public enum TicketType {
    @JsonProperty("standing") STANDING,
    @JsonProperty("seated") SEATED
}
