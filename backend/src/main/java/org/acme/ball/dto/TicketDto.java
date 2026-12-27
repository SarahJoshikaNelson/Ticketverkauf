package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.acme.ball.entity.TicketType;

/**
 * One admission ticket of a paid order. {@code ticketNumber} ({@code 000001}…, see TicketService) is the readable
 * number on the ticket and the printed ball card. The QR code (served separately) encodes a random
 * token that is deliberately not part of this DTO. {@code seat} is only set for seated tickets.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TicketDto(String ticketNumber, TicketType category, SeatDto seat, String seatLabel,
                        boolean printedTicket) {
}
