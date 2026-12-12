package org.acme.ball.domain;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Lifecycle: EMAIL (unverified) → PAYMENT (verified, awaiting transfer) → PAID; any non-cancelled → CANCELLED. */
public enum OrderStatus {
    @JsonProperty("email") EMAIL,
    @JsonProperty("payment") PAYMENT,
    @JsonProperty("paid") PAID,
    @JsonProperty("cancelled") CANCELLED
}
