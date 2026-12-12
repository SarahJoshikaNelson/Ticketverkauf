package org.acme.ball.domain;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum TicketType {
    @JsonProperty("standing") STANDING,
    @JsonProperty("seated") SEATED
}
