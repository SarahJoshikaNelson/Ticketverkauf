package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Vorball order: placed and waiting for the transfer, paid (card ready at HTL) or cancelled (stock freed). */
public enum VorballOrderStatus {
    @JsonProperty("awaiting_payment") AWAITING_PAYMENT,
    @JsonProperty("paid") PAID,
    @JsonProperty("cancelled") CANCELLED
}
