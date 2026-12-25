package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.SeatDto;
import org.acme.ball.dto.SeatHoldDto;
import org.acme.ball.dto.TableSeatsDto;
import org.acme.ball.entity.BallTable;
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
     * Pre-order hold ("Weiter" in the seat plan): atomically holds the requested number of seats at
     * each table for the browser session for {@code ball.reservation.hold-minutes}, or none of them.
     * The seats are assigned by {@link #allocate}. The session's previous holds on other seats are
     * released, so a changed selection replaces the old one; holding the same tables again keeps the
     * same seats and restarts the countdown.
     *
     * @throws ApiException 409 {@code SEAT_TAKEN} with the tables that have too few free seats;
     *     400 for an invalid token or selection
     */
    @Transactional
    public SeatHoldDto hold(List<TableSeatsDto> tables, String clientToken, Instant now) {
        presale.requireOpen(now);
        requireClientToken(clientToken);
        lockSeatPlan();
        releaseExpired(now);
        List<Seat> chosen = allocate(tables, clientToken, now);
        for (Seat previous : seats.lockHeldBy(clientToken)) {
            if (!chosen.contains(previous)) {
                previous.clearHold();
            }
        }
        Instant until = now.plus(Duration.ofMinutes(config.reservation().holdMinutes()));
        chosen.forEach(s -> s.hold(clientToken, until));
        return new SeatHoldDto(perTable(chosen), Timestamps.format(until));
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
     * Assigns seats for the requested tables: row-locks every seat of those tables (ascending id,
     * step 3 of the lock order) and, per table, picks {@code qty} available seats, preferring the
     * ones {@code clientToken} already holds, then the lowest seat numbers. Holds of
     * {@code clientToken} count as available. Call after {@link #lockSeatPlan}.
     *
     * @return the chosen seats, row-locked
     * @throws ApiException 400 {@code INVALID_SEATS} for an empty, too large or duplicated selection
     *     or a table that is not sold; 409 {@code SEAT_TAKEN} listing each table with too few free
     *     seats and how many are still free there
     */
    public List<Seat> allocate(List<TableSeatsDto> tables, String clientToken, Instant now) {
        if (tables == null || tables.isEmpty() || seatCount(tables) > config.maxSeatsPerOrder()) {
            throw invalidSeats();
        }
        Set<String> seen = new HashSet<>();
        List<Long> ids = new ArrayList<>();
        for (TableSeatsDto t : tables) {
            List<Long> atTable = seats.findIdsAtTable(t.hall(), t.table());
            if (t.qty() < 1 || atTable.isEmpty() || !seen.add(t.hall() + "-" + t.table())) {
                throw invalidSeats();
            }
            ids.addAll(atTable);
        }
        List<Seat> locked = seats.lockAll(ids);
        List<Seat> chosen = new ArrayList<>();
        List<TableSeatsDto> tooFull = new ArrayList<>();
        for (TableSeatsDto t : tables) {
            List<Seat> free = locked.stream()
                .filter(s -> s.table.hallIndex == t.hall() && s.table.tableNumber == t.table())
                .filter(s -> s.isAvailableFor(clientToken, now))
                .sorted(Comparator.comparing((Seat s) -> !s.isHeldBy(clientToken, now))
                    .thenComparingInt(s -> s.seatNumber))
                .toList();
            if (free.size() < t.qty()) {
                tooFull.add(new TableSeatsDto(t.hall(), t.table(), free.size()));
            } else {
                chosen.addAll(free.subList(0, t.qty()));
            }
        }
        if (!tooFull.isEmpty()) {
            throw new ApiException(409, "SEAT_TAKEN",
                "An mindestens einem Tisch sind inzwischen nicht mehr genug Plätze frei.", tooFull);
        }
        return chosen;
    }

    /** Seat counts per table, in the order the tables first appear. */
    public static List<TableSeatsDto> perTable(List<Seat> seatList) {
        Map<BallTable, Integer> counts = new LinkedHashMap<>();
        seatList.forEach(s -> counts.merge(s.table, 1, Integer::sum));
        return counts.entrySet().stream()
            .map(e -> new TableSeatsDto(e.getKey().hallIndex, e.getKey().tableNumber, e.getValue()))
            .toList();
    }

    private static int seatCount(List<TableSeatsDto> tables) {
        return tables.stream().mapToInt(TableSeatsDto::qty).sum();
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
        return ApiException.badRequest("INVALID_SEATS", "Bitte wähle 1 bis 6 Plätze an gültigen Tischen.");
    }
}
