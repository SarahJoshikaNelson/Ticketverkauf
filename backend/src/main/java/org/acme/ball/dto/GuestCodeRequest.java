package org.acme.ball.dto;

/** The 6-digit code from the guest login mail, for the address it was sent to. */
public record GuestCodeRequest(String email, String code) {
}
