package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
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
     * Tickets with a printed ball card of all non-cancelled orders, with order and seat, by booking
     * number and then ticket number (so the cards of one order stay together).
     */
    public List<Ticket> findPrinted() {
        return getEntityManager().createQuery("""
                select t from Ticket t join fetch t.order o left join fetch t.seat s left join fetch s.table
                where t.printedTicket = true and o.status <> :cancelled
                order by o.code, t.ticketNumber""", Ticket.class)
            .setParameter("cancelled", OrderStatus.CANCELLED)
            .getResultList();
    }

    public TicketCounter lockCounter() {
        return getEntityManager().find(TicketCounter.class, TicketCounter.ID, LockModeType.PESSIMISTIC_WRITE);
    }
}
