package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/** One address of an invite run: {@code sent}, {@code resent} (same unused link again), {@code invalid} or {@code failed}. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PresaleInviteResultDto(String email, String status, String message) {
}
