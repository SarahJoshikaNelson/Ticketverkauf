package org.acme.ball.dto;

import java.math.BigDecimal;
import java.util.List;
import org.acme.ball.domain.BookingMode;
import org.acme.ball.domain.Order;
import org.acme.ball.domain.OrderStatus;
import org.acme.ball.domain.Seat;
import org.acme.ball.domain.TicketType;

public record OrderDto(String id, String name, String email, BookingMode mode, TicketType type, int qty,
                       List<Seat> seats, BigDecimal amount, OrderStatus status, String created, boolean seed) {

    public static OrderDto of(Order o) {
        return new OrderDto(o.id, o.name, o.email, o.mode, o.type, o.qty, o.seats, o.amount, o.status,
            o.created, o.seed);
    }
}
