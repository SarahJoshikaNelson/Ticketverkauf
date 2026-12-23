package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Outcome of a ticket scan at the entrance. Serialised in lowercase, as the frontend expects. */
public enum CheckInResult {
    @JsonProperty("valid") VALID,
    @JsonProperty("already_used") ALREADY_USED,
    @JsonProperty("cancelled") CANCELLED,
    @JsonProperty("unknown") UNKNOWN
}
