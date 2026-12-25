package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/** A presale invite for the admin list; {@code status} is {@code used} or {@code unused}. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PresaleTokenDto(long id, String email, String token, String status, String link, String createdAt,
                              String usedAt, String orderId) {
}
