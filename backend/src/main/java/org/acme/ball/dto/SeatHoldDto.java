package org.acme.ball.dto;

import java.util.List;

/** The held seats per table and when the hold ends (ISO, Vienna offset). */
public record SeatHoldDto(List<TableSeatsDto> tables, String holdExpiresAt) {
}
