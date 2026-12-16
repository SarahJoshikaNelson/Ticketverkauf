package org.acme.ball.dto;

import java.util.List;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.TicketType;

/**
 * {@code qty} is used for standing tickets; for seated tickets it is the sum of
 * {@code tables[].qty} (seats per table; the server assigns the seats).
 * {@code printed}: printed tickets to pick up in addition to the digital ones (surcharge per ticket).
 * {@code clientToken}: the browser session that holds the seats ({@code POST /api/seats/hold}); its
 * holds count as free for this order. Optional: without it only unheld seats can be ordered.
 */
public record CreateOrderRequest(String name, String email, BookingMode mode, TicketType type, int qty,
                                 List<TableSeatsDto> tables, boolean consent, boolean printed, String clientToken) {
}
