package org.acme.ball.dto;

/** Booking number + the e-mail key from the confirmation link ({@code &k=}). */
public record GuestFromOrderRequest(String orderId, String key) {
}
