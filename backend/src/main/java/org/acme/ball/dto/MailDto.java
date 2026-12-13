package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.acme.ball.entity.MailKind;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record MailDto(String id, MailKind kind, String email, String name, String orderId, String created,
                      boolean used) {
}
