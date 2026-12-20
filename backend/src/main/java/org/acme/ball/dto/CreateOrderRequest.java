package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import java.util.List;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.TicketType;

/**
 * {@code qty} is used for standing tickets; for seated tickets the quantity is {@code seats.size()}.
 * {@code printed}: printed tickets to pick up in addition to the digital ones (surcharge per ticket).
 * {@code clientToken}: the browser session that holds the seats ({@code POST /api/seats/hold}); its
 * holds count as free for this order. Optional: without it only unheld seats can be ordered.
 * {@code studentDiscount}: one standard ticket at the student price (signed-in HTL account, once per account).
 */
public record CreateOrderRequest(String name, String email, BookingMode mode, TicketType type, int qty,
                                 List<SeatDto> seats, boolean consent, boolean printed, String clientToken,
                                 @JsonAlias("studentTicket") boolean studentDiscount) {
}
