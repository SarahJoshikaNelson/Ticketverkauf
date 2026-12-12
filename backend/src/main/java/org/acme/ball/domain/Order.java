package org.acme.ball.domain;

import java.math.BigDecimal;
import java.util.List;

/** Internal booking entity; exposed only through {@link org.acme.ball.dto.OrderDto}. */
public class Order {

    public final String id;
    public final String name;
    public final String email;
    public final BookingMode mode;
    public final TicketType type;
    public final int qty;
    public final List<Seat> seats;
    public final BigDecimal amount;
    public final String created;
    public final boolean seed;
    public OrderStatus status;

    public Order(String id, String name, String email, BookingMode mode, TicketType type, int qty,
                 List<Seat> seats, BigDecimal amount, OrderStatus status, String created, boolean seed) {
        this.id = id;
        this.name = name;
        this.email = email;
        this.mode = mode;
        this.type = type;
        this.qty = qty;
        this.seats = List.copyOf(seats);
        this.amount = amount;
        this.status = status;
        this.created = created;
        this.seed = seed;
    }

    /** Pending e-mail confirmations hold their tickets just like confirmed ones. */
    public boolean holdsInventory() {
        return status != OrderStatus.CANCELLED;
    }
}
