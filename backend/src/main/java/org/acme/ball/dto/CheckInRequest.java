package org.acme.ball.dto;

/** {@code token}: the content of a scanned QR code. */
public record CheckInRequest(String token) {
}
