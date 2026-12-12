package org.acme.ball.domain;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum MailKind {
    @JsonProperty("verify") VERIFY,
    @JsonProperty("payment") PAYMENT,
    @JsonProperty("login") LOGIN
}
