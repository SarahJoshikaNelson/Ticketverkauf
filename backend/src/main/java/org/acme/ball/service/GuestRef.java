package org.acme.ball.service;

/** A guest whose e-mail address is confirmed (valid {@code X-Guest-Session}). */
public record GuestRef(String email, String name) {
}
