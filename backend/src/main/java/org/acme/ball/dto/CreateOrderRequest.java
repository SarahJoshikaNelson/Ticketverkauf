package org.acme.ball.dto;

import java.util.List;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.TicketType;

/** {@code qty} is used for standing tickets; for seated tickets the quantity is {@code seats.size()}. */
public record CreateOrderRequest(String name, String email, BookingMode mode, TicketType type, int qty,
                                 List<SeatDto> seats, boolean consent) {
}
