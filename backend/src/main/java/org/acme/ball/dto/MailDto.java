package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.acme.ball.domain.DemoMail;
import org.acme.ball.domain.MailKind;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record MailDto(String id, MailKind kind, String email, String name, String orderId, String created,
                      boolean used) {

    public static MailDto of(DemoMail m) {
        return new MailDto(m.id, m.kind, m.email, m.name, m.orderId, m.created, m.used);
    }
}
