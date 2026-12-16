package org.acme.ball.dto;

import java.util.List;

/** Seats to hold for a browser session ({@code clientToken}, a random id kept in sessionStorage). */
public record SeatHoldRequest(String clientToken, List<SeatDto> seats) {
}
