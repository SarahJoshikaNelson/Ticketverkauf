package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** How an order was placed: as a guest or with a confirmed school login. */
public enum BookingMode {
    @JsonProperty("guest") GUEST,
    @JsonProperty("student") STUDENT
}
