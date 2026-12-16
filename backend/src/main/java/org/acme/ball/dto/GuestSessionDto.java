package org.acme.ball.dto;

/** A new guest session: send {@code token} as header {@code X-Guest-Session}. */
public record GuestSessionDto(String token, String name, String email, String expiresAt) {
}
