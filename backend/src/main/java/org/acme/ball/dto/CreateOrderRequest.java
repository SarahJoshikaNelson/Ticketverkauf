package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import java.util.List;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.TicketType;

/**
 * One order may combine standard tickets and seats: {@code standingQty} standard tickets plus one seat
 * ticket per entry of {@code seats} (at least one ticket in total, at most {@code ball.max-per-order}).
 * The older one-type form is still accepted: {@code type: standing} with {@code qty}, or
 * {@code type: seated} with {@code seats}; {@code standingQty} must then be absent.
 * {@code printed}: printed tickets to pick up in addition to the digital ones (surcharge per ticket).
 * {@code clientToken}: the browser session that holds the seats ({@code POST /api/seats/hold}); its
 * holds count as free for this order. Optional: without it only unheld seats can be ordered.
 * {@code studentDiscount}: one standard ticket at the student price (signed-in HTL account, once per account).
 */
public record CreateOrderRequest(String name, String email, BookingMode mode, TicketType type, int qty,
                                 Integer standingQty, List<SeatDto> seats, boolean consent, boolean printed,
                                 String clientToken, @JsonAlias("studentTicket") boolean studentDiscount) {

    /** Standard tickets asked for, in either form. */
    public int standingTickets() {
        if (standingQty != null) {
            return standingQty;
        }
        return type == TicketType.STANDING ? qty : 0;
    }

    /** Seats asked for, in either form (the old standing form ignored {@code seats}). */
    public List<SeatDto> seatList() {
        if (seats == null || (standingQty == null && type == TicketType.STANDING)) {
            return List.of();
        }
        return seats;
    }
}
