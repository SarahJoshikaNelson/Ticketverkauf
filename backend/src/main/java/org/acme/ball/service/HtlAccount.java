package org.acme.ball.service;

/**
 * A signed-in HTL Leonding Keycloak user. {@code subject} ({@code sub}) is the stable account id
 * the student discount is tied to; the other fields may be {@code null} if the token lacks them.
 */
public record HtlAccount(String subject, String username, String email, String name) {
}
