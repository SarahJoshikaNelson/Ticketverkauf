package org.acme.ball.dto;

/** The secret from a login link ({@code #meine-tickets?login=<token>}). */
public record GuestTokenRequest(String token) {
}
