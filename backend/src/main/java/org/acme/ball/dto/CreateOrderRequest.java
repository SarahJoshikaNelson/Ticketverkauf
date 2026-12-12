package org.acme.ball.dto;

import java.util.List;
import org.acme.ball.domain.BookingMode;
import org.acme.ball.domain.Seat;
import org.acme.ball.domain.TicketType;

/** {@code qty} is used for standing tickets; for seated tickets the quantity is {@code seats.size()}. */
public record CreateOrderRequest(String name, String email, BookingMode mode, TicketType type, int qty,
                                 List<Seat> seats, boolean consent) {
}
