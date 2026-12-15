package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Kind of simulated e-mail. */
public enum MailKind {
    @JsonProperty("verify") VERIFY,
    @JsonProperty("payment") PAYMENT,
    @JsonProperty("login") LOGIN,
    @JsonProperty("tickets") TICKETS
}
