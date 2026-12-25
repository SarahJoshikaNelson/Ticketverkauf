package org.acme.ball.dto;

import java.util.List;

/**
 * Seats per table to hold for a browser session ({@code clientToken}, a random id kept in sessionStorage).
 * {@code presaleToken}: required (but not used up) while the sale mode is {@code PRESALE}.
 */
public record SeatHoldRequest(String clientToken, List<TableSeatsDto> tables, String presaleToken) {
}
