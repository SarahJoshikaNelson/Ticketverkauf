package org.acme.ball.dto;

/** An order this browser knows: booking number plus its access token. */
public record OrderRefDto(String id, String token) {
}
