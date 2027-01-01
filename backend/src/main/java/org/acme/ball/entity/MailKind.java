package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Kind of e-mail sent. */
public enum MailKind {
    @JsonProperty("verify") VERIFY,
    @JsonProperty("payment") PAYMENT,
    @JsonProperty("tickets") TICKETS,
    @JsonProperty("guest-link") GUEST_LINK,
    @JsonProperty("presale-invite") PRESALE_INVITE,
    @JsonProperty("vorball-verify") VORBALL_VERIFY,
    @JsonProperty("vorball-order") VORBALL_ORDER,
    @JsonProperty("vorball-paid") VORBALL_PAID
}
