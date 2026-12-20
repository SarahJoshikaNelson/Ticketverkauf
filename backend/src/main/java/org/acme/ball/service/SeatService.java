package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.SeatDto;
import org.acme.ball.dto.SeatHoldDto;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.Seat;
import org.acme.ball.entity.SeatStatus;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.entity.TicketType;
import org.acme.ball.repository.SeatRepository;
import org.acme.ball.repository.TicketCategoryRepository;

/**
 * Seat state transitions. A new order RESERVES its seats until a deadline; confirming the e-mail
 * BOOKS them; cancellation or an expired reservation makes them FREE again.
 *
 * <p><b>Lock order.</b> Every transaction that changes seat state locks rows in the same order:
 * (1) the SEATED {@code ticket_category} row ({@link #lockSeatPlan}), (2) at most one order row,
 * (3) seat rows in ascending id. Step 1 serialises all seat changes (booking, confirming,
 * cancelling, expiry), so two of them can never hold locks the other one waits for: no deadlock,
 * whichever seats overlap and in whichever order they were requested. An order with standard tickets
 * AND seats takes the STANDING category row before step 1; nothing ever locks SEATED and then
 * STANDING, so this cannot form a cycle either.
 */
@ApplicationScoped
public class SeatService {

    private static final java.util.regex.Pattern CLIENT_TOKEN = java.util.regex.Pattern.compile("[A-Za-z0-9-]{16,64}");

    private final SeatRepository seats;
    private final TicketCategoryRepository categories;
    private final BallConfig config;
    private final PresaleService presale;

    public SeatService(SeatRepository seats, TicketCategoryRepository categories, BallConfig config,
                       PresaleService presale) {
        this.seats = seats;
        this.categories = categories;
        this.config = config;
        this.presale = presale;
    }

    /**
     * Pre-order hold ("Weiter" in the seat plan): atomically holds all requested seats for the
     * browser session for {@code ball.reservation.hold-minutes}, or none of them. Follows the lock
     * order (seat plan, then seats in ascending id) and checks only after the locks are held. The
     * session's previous holds on other seats are released, so a changed selection replaces the old
     * one; holding the same seats again restarts the countdown.
     *
     * @throws ApiException 409 {@code SEAT_TAKEN} with the affected seats if any is booked,
     *     reserved or held by someone else; 400 for an invalid token or selection
     */
    @Transactional
    public SeatHoldDto hold(List<SeatDto> positions, String clientToken, Instant now) {
        presale.requireOpen(now);
        requireClientToken(clientToken);
        if (positions == null || positions.isEmpty() || positions.size() > config.maxPerOrder()) {
            throw invalidSeats();
        }
        lockSeatPlan();
        releaseExpired(now);
        List<Seat> locked = lockRequested(positions);
        List<SeatDto> taken = unavailable(locked, clientToken, now);
        if (!taken.isEmpty()) {
            throw new ApiException(409, "SEAT_TAKEN",
                "Mindestens ein ausgewählter Platz wurde gerade von jemand anderem reserviert.", taken);
        }
        for (Seat previous : seats.lockHeldBy(clientToken)) {
            if (!locked.contains(previous)) {
                previous.clearHold();
            }
        }
        Instant until = now.plus(Duration.ofMinutes(config.reservation().holdMinutes()));
        locked.forEach(s -> s.hold(clientToken, until));
        return new SeatHoldDto(locked.stream().map(SeatService::toDto).toList(), Timestamps.format(until));
    }

    /** Releases every hold of the browser session (back to the seat plan, timer ran out). */
    @Transactional
    public void releaseHolds(String clientToken) {
        requireClientToken(clientToken);
        lockSeatPlan();
        seats.lockHeldBy(clientToken).forEach(Seat::clearHold);
    }

    private static void requireClientToken(String clientToken) {
        if (clientToken == null || !CLIENT_TOKEN.matcher(clientToken).matches()) {
            throw ApiException.badRequest("INVALID_CLIENT_TOKEN", "Ungültige Sitzung. Bitte lade die Seite neu.");
        }
    }

    /**
     * Step 1 of the lock order: row-locks the SEATED category until the transaction ends. Call it
     * first in every transaction that changes seat state, before locking an order or a seat.
     * Re-entrant within a transaction.
     */
    public void lockSeatPlan() {
        categories.findByTypeForUpdate(TicketType.SEATED)
            .orElseThrow(() -> new IllegalStateException("Missing ticket category SEATED"));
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

    /**
     * The positions among {@code locked} that are booked, reserved or held by another browser
     * session right now. Holds of {@code clientToken} count as available.
     */
    public List<SeatDto> unavailable(List<Seat> locked, String clientToken, Instant now) {
        return locked.stream().filter(s -> !s.isAvailableFor(clientToken, now)).map(SeatService::toDto).toList();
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
        lockSeatPlan();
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

    /** Seats unavailable to the given browser session (its own holds are left out). */
    public List<SeatDto> occupied(Instant now, String clientToken) {
        return seats.findOccupied(now, clientToken).stream().map(SeatService::toDto).toList();
    }

    public static SeatDto toDto(Seat seat) {
        return new SeatDto(seat.table.hallIndex, seat.table.tableNumber, seat.seatNumber);
    }

    private static ApiException invalidSeats() {
        return ApiException.badRequest("INVALID_SEATS", "Bitte wähle 1 bis 6 gültige Sitzplätze.");
    }
}
