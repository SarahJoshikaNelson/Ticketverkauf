package org.acme.ball.service;

import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.CheckInDto;
import org.acme.ball.dto.TicketDto;
import org.acme.ball.entity.CheckInResult;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.Seat;
import org.acme.ball.entity.Ticket;
import org.acme.ball.entity.TicketCounter;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.entity.TicketType;
import org.acme.ball.repository.TicketRepository;

/**
 * Admission tickets: issued once per paid order (one per person, a random QR token each). Numbers
 * are six digits ({@code 000001}…) from two ranges ({@code ball.tickets.*}): orders with printed ball
 * cards use the printed range (like the print shop's numbered cards, default 1–1000), digital-only
 * orders the range above it (default from 1001), so no number exists twice. Each ticket is
 * checked in once at the entrance.
 */
@ApplicationScoped
public class TicketService {

    private final TicketRepository repo;
    private final BallConfig.Tickets ranges;

    public TicketService(TicketRepository repo, BallConfig config) {
        this.repo = repo;
        this.ranges = config.tickets();
    }

    /** The ranges must not overlap, or a number could be given out twice: refuse to start. */
    void checkRanges(@Observes StartupEvent event) {
        if (ranges.printedStart() < 1 || ranges.printedEnd() < ranges.printedStart()
            || ranges.digitalStart() <= ranges.printedEnd()) {
            throw new IllegalStateException("Ungültige Ticketnummern-Bereiche: gedruckt %d–%d, digital ab %d "
                .formatted(ranges.printedStart(), ranges.printedEnd(), ranges.digitalStart())
                + "(TICKET_DIGITAL_START muss über TICKET_PRINTED_END liegen)");
        }
    }

    public static String ticketNumber(int n) {
        return "%06d".formatted(n);
    }

    /**
     * Order creation with printed cards: rejects the order when the printed range has no room left
     * for its cards. Counts the numbers given out so far plus the cards of unpaid printed orders,
     * under the printed counter's row lock, so parallel orders cannot oversell the range.
     */
    public void reservePrintedNumbers(int cards) {
        TicketCounter counter = repo.lockCounter(TicketCounter.PRINTED, ranges.printedStart());
        long taken = (counter.nextNumber - ranges.printedStart()) + repo.pendingPrintedCards();
        long left = ranges.printedEnd() - ranges.printedStart() + 1 - taken;
        if (cards > left) {
            throw ApiException.conflict("PRINTED_SOLD_OUT", left <= 0
                ? "Gedruckte Tickets sind leider ausverkauft. Bitte bestelle ohne gedruckte Tickets."
                : "Es gibt nur noch " + left + " gedruckte Tickets. Bitte wähle weniger Tickets oder bestelle "
                    + "ohne gedruckte Tickets.");
        }
    }

    /** Text encoded in a ticket's QR code: only the random token, never the guessable number. */
    public static String qrPayload(Ticket ticket) {
        return ticket.qrToken;
    }

    /**
     * Creates the order's tickets, if it has none yet. Runs inside the payment transaction: the
     * counter row lock keeps the numbering consecutive, and a rollback discards the numbers again.
     * Printed orders draw from the printed range, all others from the digital range.
     */
    public List<Ticket> issue(TicketOrder order) {
        List<Ticket> existing = repo.findByOrder(order);
        if (!existing.isEmpty()) {
            return existing;
        }
        TicketCounter counter = order.printed
            ? repo.lockCounter(TicketCounter.PRINTED, ranges.printedStart())
            : repo.lockCounter(TicketCounter.DIGITAL, ranges.digitalStart());
        // Order creation reserves room in the printed range; this only guards against a range that
        // was made smaller after the order was placed.
        if (order.printed && counter.nextNumber + order.cards() - 1 > ranges.printedEnd()) {
            throw ApiException.conflict("PRINTED_NUMBERS_EXHAUSTED", "Die Nummern für gedruckte Tickets sind "
                + "aufgebraucht (bis " + ticketNumber(ranges.printedEnd()) + "). Bitte TICKET_PRINTED_END erhöhen.");
        }
        List<Ticket> issued = new ArrayList<>();
        for (int i = 0; i < order.cards(); i++) {
            Ticket t = new Ticket();
            t.ticketNumber = ticketNumber(counter.nextNumber++);
            t.qrToken = UUID.randomUUID().toString();
            t.order = order;
            t.position = i + 1;
            // One admission ticket per standard ticket, the seats attached to the first of them. Seats
            // beyond the standard tickets get a seat card of their own (category SEATED, no admission).
            t.category = i < order.standingQty ? TicketType.STANDING : TicketType.SEATED;
            t.seat = i < order.seats.size() ? order.seats.get(i) : null;
            t.printedTicket = order.printed;
            repo.persist(t);
            issued.add(t);
        }
        return issued;
    }

    /**
     * Scan at the entrance. The ticket row lock is held until the commit, so of several parallel scans
     * exactly one is {@code VALID}. The order is loaded after the lock, so its status is current.
     */
    @Transactional
    public CheckInDto checkIn(String token, Instant now) {
        // A QR token is a UUID, so anything longer (a foreign QR code) needs no query.
        Ticket ticket = token == null || token.isBlank() || token.length() > 36
            ? null : repo.findByTokenForUpdate(token).orElse(null);
        if (ticket == null) {
            return new CheckInDto(CheckInResult.UNKNOWN, null, null, null, null, null);
        }
        CheckInResult result;
        if (ticket.order.status == OrderStatus.CANCELLED) {
            result = CheckInResult.CANCELLED;
        } else if (ticket.checkedInAt != null) {
            result = CheckInResult.ALREADY_USED;
        } else {
            // Microseconds as stored, so later scans report exactly the same time.
            ticket.checkedInAt = now.truncatedTo(ChronoUnit.MICROS);
            result = CheckInResult.VALID;
        }
        return new CheckInDto(result, ticket.ticketNumber, ticket.category,
            ticket.seat == null ? null : label(ticket.seat), ticket.order.name, ticket.checkedInAt);
    }

    /** The order's issued tickets (empty until it is paid). */
    public List<Ticket> issued(TicketOrder order) {
        return repo.findByOrder(order);
    }

    /** Issued tickets of many orders, by order id (one query for the admin list). */
    public Map<Long, List<Ticket>> issuedByOrder(Collection<Long> orderIds) {
        return repo.findByOrderIds(orderIds).stream()
            .collect(Collectors.groupingBy(t -> t.order.id, Collectors.toList()));
    }

    public Optional<Ticket> findInOrder(TicketOrder order, String ticketNumber) {
        return issued(order).stream().filter(t -> t.ticketNumber.equalsIgnoreCase(ticketNumber)).findFirst();
    }

    /** {@code null} while no tickets are issued, so the field is left out of the order JSON. */
    public static List<TicketDto> toDtos(List<Ticket> tickets) {
        return tickets.isEmpty() ? null : tickets.stream().map(TicketService::toDto).toList();
    }

    public static TicketDto toDto(Ticket t) {
        return new TicketDto(t.ticketNumber, t.category, t.seat == null ? null : SeatService.toDto(t.seat),
            t.seat == null ? null : label(t.seat), t.printedTicket);
    }

    /** Hall and table of a seat; seats are assigned by the server, so the seat number is not shown. */
    public static String label(Seat seat) {
        return "%s · Tisch %d".formatted(seat.table.hallName, seat.table.tableNumber);
    }
}