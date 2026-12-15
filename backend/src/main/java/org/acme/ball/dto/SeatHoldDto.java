package org.acme.ball.dto;

import java.util.List;

/** The held seats and when the hold ends (ISO, Vienna offset). */
public record SeatHoldDto(List<SeatDto> seats, String holdExpiresAt) {
}
