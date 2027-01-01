package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.Ticket;
import org.acme.ball.entity.TicketCounter;
import org.acme.ball.entity.TicketOrder;

@ApplicationScoped
public class TicketRepository implements PanacheRepository<Ticket> {

    /** The order's tickets in order, with their seats. */
    public List<Ticket> findByOrder(TicketOrder order) {
        return getEntityManager().createQuery("""
                select t from Ticket t left join fetch t.seat s left join fetch s.table
                where t.order = :order order by t.position""", Ticket.class)
            .setParameter("order", order)
            .getResultList();
    }

    /** Tickets of several orders at once (admin list), with their seats. */
    public List<Ticket> findByOrderIds(Collection<Long> orderIds) {
        if (orderIds.isEmpty()) {
            return List.of();
        }
        return getEntityManager().createQuery("""
                select t from Ticket t left join fetch t.seat s left join fetch s.table
                where t.order.id in :ids order by t.order.id, t.position""", Ticket.class)
            .setParameter("ids", orderIds)
            .getResultList();
    }

    /** Row-locks only the ticket, so parallel scans of one code are checked one after the other. */
    public Optional<Ticket> findByTokenForUpdate(String token) {
        return find("qrToken", token).withLock(LockModeType.PESSIMISTIC_WRITE).firstResultOptional();
    }

    /**
     * Tickets with a printed ball card of all non-cancelled orders, with order and seat, by ticket
     * number: the pages come out in the same order as the print shop's numbered cards (the cards of
     * one order have consecutive numbers, so they stay together).
     */
    public List<Ticket> findPrinted() {
        return getEntityManager().createQuery("""
                select t from Ticket t join fetch t.order o left join fetch t.seat s left join fetch s.table
                where t.printedTicket = true and o.status <> :cancelled
                order by t.ticketNumber""", Ticket.class)
            .setParameter("cancelled", OrderStatus.CANCELLED)
            .getResultList();
    }

    /**
     * Printed cards still owed to unpaid orders (they get their numbers once paid): reserved from the
     * printed range already, so it cannot be oversold.
     */
    public long pendingPrintedCards() {
        return getEntityManager().createQuery("""
                select coalesce(sum(case when o.standingQty > o.seatedQty then o.standingQty else o.seatedQty end), 0)
                from TicketOrder o where o.printed = true and o.status in :open""", Long.class)
            .setParameter("open", List.of(OrderStatus.EMAIL, OrderStatus.PAYMENT))
            .getSingleResult();
    }

    /**
     * Row-locks the counter of one number range ({@link TicketCounter#DIGITAL} or
     * {@link TicketCounter#PRINTED}), creating it with {@code start} on first use. A counter below
     * {@code start} (e.g. after the range moved) jumps up to it.
     */
    public TicketCounter lockCounter(long id, int start) {
        var em = getEntityManager();
        TicketCounter counter = em.find(TicketCounter.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (counter == null) {
            try {
                QuarkusTransaction.requiringNew().run(() -> {
                    TicketCounter row = new TicketCounter();
                    row.id = id;
                    row.nextNumber = start;
                    getEntityManager().persist(row);
                });
            } catch (RuntimeException e) {
                // created by a parallel request meanwhile (duplicate key); the lock below decides
            }
            counter = em.find(TicketCounter.class, id, LockModeType.PESSIMISTIC_WRITE);
            if (counter == null) {
                throw new IllegalStateException("ticket_counter row " + id + " missing");
            }
        }
        if (counter.nextNumber < start) {
            counter.nextNumber = start;
        }
        return counter;
    }
}
