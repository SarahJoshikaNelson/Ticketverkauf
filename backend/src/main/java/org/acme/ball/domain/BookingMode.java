package org.acme.ball.domain;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum BookingMode {
    @JsonProperty("guest") GUEST,
    @JsonProperty("student") STUDENT
}
