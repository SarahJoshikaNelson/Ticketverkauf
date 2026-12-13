package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.acme.ball.dto.SeatDto;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.Seat;
import org.acme.ball.entity.SeatStatus;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.repository.SeatRepository;

/**
 * Seat state transitions. A new order RESERVES its seats until a deadline; confirming the e-mail
 * BOOKS them; cancellation or an expired reservation makes them FREE again.
 */
@ApplicationScoped
public class SeatService {

    private final SeatRepository seats;

    public SeatService(SeatRepository seats) {
        this.seats = seats;
    }

    /**
     * Resolves and row-locks the requested positions.
     *
     * @throws ApiException {@code INVALID_SEATS} if a position is duplicated or does not exist
     */
    public List<Seat> lockRequested(List<SeatDto> positions) {
        if (new LinkedHashSet<>(positions).size() != positions.size()) {
            throw invalidSeats();
        }
        List<Long> ids = new ArrayList<>();
        for (SeatDto p : positions) {
            ids.add(seats.findIdAt(p.hall(), p.table(), p.seat()).orElseThrow(SeatService::invalidSeats));
        }
        return seats.lockAll(ids);
    }

    /** The positions among {@code locked} that another order holds right now. */
    public List<SeatDto> unavailable(List<Seat> locked, Instant now) {
        return locked.stream().filter(s -> !s.isAvailable(now)).map(SeatService::toDto).toList();
    }

    public void reserve(List<Seat> locked, TicketOrder order, Instant until) {
        locked.forEach(s -> s.reserve(order, until));
        order.seats.addAll(locked);
    }

    /** Turns the order's reservations into bookings once its e-mail is confirmed. */
    public void book(TicketOrder order) {
        seats.findHeldBy(order).forEach(Seat::book);
    }

    /** Frees every seat the order still holds. Seats since taken by another order are untouched. */
    public void release(TicketOrder order) {
        seats.findHeldBy(order).forEach(Seat::release);
    }

    /** True if a seated order no longer holds all its seats, i.e. its reservation ran out. */
    public boolean reservationExpired(TicketOrder order, Instant now) {
        return order.seats.stream().anyMatch(s -> s.heldBy != order
            || (s.status == SeatStatus.RESERVED && !s.reservedUntil.isAfter(now)));
    }

    /**
     * Releases every reservation whose deadline has passed and cancels the unconfirmed orders that
     * held them.
     *
     * @return the number of orders that expired
     */
    @Transactional
    public int releaseExpired(Instant now) {
        Set<TicketOrder> expired = new LinkedHashSet<>();
        for (Seat seat : seats.findExpiredReservations(now)) {
            if (seat.heldBy != null) {
                expired.add(seat.heldBy);
            }
            seat.release();
        }
        for (TicketOrder order : expired) {
            if (order.status == OrderStatus.EMAIL) {
                order.status = OrderStatus.CANCELLED;
                order.holdExpired = true;
            }
            release(order);
        }
        return expired.size();
    }

    public List<SeatDto> occupied(Instant now) {
        return seats.findOccupied(now).stream().map(SeatService::toDto).toList();
    }

    public static SeatDto toDto(Seat seat) {
        return new SeatDto(seat.table.hallIndex, seat.table.tableNumber, seat.seatNumber);
    }

    private static ApiException invalidSeats() {
        return ApiException.badRequest("INVALID_SEATS", "Bitte wähle 1 bis 6 gültige Sitzplätze.");
    }
}
