package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/** {@code GET /api/presale/validate}: {@code email} only for a known link; {@code used} when it was already used. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PresaleValidationDto(boolean valid, String email, boolean used) {
}
