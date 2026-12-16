package org.acme.ball.dto;

/** Bearer token for the admin API and when it expires (ISO, Vienna offset). */
public record AdminTokenDto(String token, String expiresAt) {
}
