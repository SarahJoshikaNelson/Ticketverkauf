package org.acme.ball.dto;

/** Asks for a login link to {@code email}; {@code name} is used in the e-mail and for the session. */
public record GuestLinkRequest(String name, String email) {
}
