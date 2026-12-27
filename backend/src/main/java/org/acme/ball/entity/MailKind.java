package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Kind of e-mail sent. */
public enum MailKind {
    @JsonProperty("verify") VERIFY,
    @JsonProperty("payment") PAYMENT,
    @JsonProperty("tickets") TICKETS,
    @JsonProperty("guest-link") GUEST_LINK,
    @JsonProperty("presale-invite") PRESALE_INVITE,
    @JsonProperty("vorball-order") VORBALL_ORDER,
    @JsonProperty("vorball-paid") VORBALL_PAID,
    @JsonProperty("vorball-invite") VORBALL_INVITE,
    @JsonProperty("vorball-free") VORBALL_FREE
}
