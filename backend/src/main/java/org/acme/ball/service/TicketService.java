package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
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
 * Admission tickets: issued once per paid order (one per person, consecutive numbers
 * {@code CARS-0001}…, a random QR token each) and checked in once at the entrance.
 */
@ApplicationScoped
public class TicketService {

    private final TicketRepository repo;

    public TicketService(TicketRepository repo) {
        this.repo = repo;
    }

    public static String ticketNumber(int n) {
        return "CARS-%04d".formatted(n);
    }

    /** Text encoded in a ticket's QR code: only the random token, never the guessable number. */
    public static String qrPayload(Ticket ticket) {
        return ticket.qrToken;
    }

    /**
     * Creates the order's tickets, if it has none yet. Runs inside the payment transaction: the
     * counter row lock keeps the numbering consecutive, and a rollback discards the numbers again.
     */
    public List<Ticket> issue(TicketOrder order) {
        List<Ticket> existing = repo.findByOrder(order);
        if (!existing.isEmpty()) {
            return existing;
        }
        TicketCounter counter = repo.lockCounter();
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
