package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import java.util.List;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.TicketType;

/**
 * One order may combine standard tickets and seats: {@code standingQty} standard tickets plus
 * seats at tables, {@code tables[].qty} per table (the server assigns the seats); at least one
 * ticket in total, at most {@code ball.max-per-order}. The older one-type form is still accepted:
 * {@code type: standing} with {@code qty}, or {@code type: seated} with {@code tables};
 * {@code standingQty} must then be absent.
 * {@code printed}: printed tickets to pick up in addition to the digital ones (surcharge per ticket).
 * {@code clientToken}: the browser session that holds the seats ({@code POST /api/seats/hold}); its
 * holds count as free for this order. Optional: without it only unheld seats can be ordered.
 * {@code studentDiscount}: one standard ticket at the student price (signed-in HTL account, once per account).
 * {@code presaleToken}: the one-time presale invite token; required (and used up) while the sale mode is {@code PRESALE}.
 */
public record CreateOrderRequest(String name, String email, BookingMode mode, TicketType type, int qty,
                                 Integer standingQty, List<TableSeatsDto> tables, boolean consent, boolean printed,
                                 String clientToken, @JsonAlias("studentTicket") boolean studentDiscount,
                                 String presaleToken) {

    /** Standard tickets asked for, in either form. */
    public int standingTickets() {
        if (standingQty != null) {
            return standingQty;
        }
        return type == TicketType.STANDING ? qty : 0;
    }

    /** Seats per table asked for, in either form (the old standing form ignored {@code tables}). */
    public List<TableSeatsDto> tableList() {
        if (tables == null || (standingQty == null && type == TicketType.STANDING)) {
            return List.of();
        }
        return tables;
    }
}
