package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * One admission ticket of a paid order. {@code id} (e.g. {@code BALL-1A2B3C4D-01}) is what the QR
 * code encodes; {@code seat} is only set for seated tickets.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TicketDto(String id, SeatDto seat, String seatLabel) {
}
