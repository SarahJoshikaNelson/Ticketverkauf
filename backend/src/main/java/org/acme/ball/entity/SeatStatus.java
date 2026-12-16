package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** FREE → RESERVED (unconfirmed order, expires) → BOOKED (e-mail confirmed). Back to FREE on cancellation or expiry. */
public enum SeatStatus {
    @JsonProperty("free") FREE,
    @JsonProperty("reserved") RESERVED,
    @JsonProperty("booked") BOOKED
}
