package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.acme.ball.dto.TicketDto;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.Seat;
import org.acme.ball.entity.TicketOrder;

/**
 * Admission tickets of a paid order. They are derived from the order rather than stored: ticket
 * {@code n} of order {@code BALL-1A2B3C4D} is {@code BALL-1A2B3C4D-0n}, and for seated orders it
 * belongs to the order's {@code n}-th seat.
 */
@ApplicationScoped
public class TicketService {

    /** Text encoded in a ticket's QR code; the entrance scanner looks up the ticket id. */
    public static String qrPayload(String ticketId) {
        return "MATURABALL-HTL-LEONDING:" + ticketId;
    }

    /** The order's tickets, or {@code null} unless it is paid. */
    public List<TicketDto> tickets(TicketOrder order) {
        if (order.status != OrderStatus.PAID) {
            return null;
        }
        List<TicketDto> tickets = new ArrayList<>();
        for (int i = 0; i < order.qty; i++) {
            String id = "%s-%02d".formatted(order.code, i + 1);
            Seat seat = i < order.seats.size() ? order.seats.get(i) : null;
            tickets.add(seat == null
                ? new TicketDto(id, null, null)
                : new TicketDto(id, SeatService.toDto(seat), label(seat)));
        }
        return tickets;
    }

    public Optional<TicketDto> find(TicketOrder order, String ticketId) {
        List<TicketDto> tickets = tickets(order);
        return tickets == null ? Optional.empty() : tickets.stream().filter(t -> t.id().equals(ticketId)).findFirst();
    }

    public static String label(Seat seat) {
        return "%s · Tisch %d · Platz %d".formatted(seat.table.hallName, seat.table.tableNumber, seat.seatNumber);
    }
}
