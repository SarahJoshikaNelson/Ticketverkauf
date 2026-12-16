package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.entity.TicketType;

@ApplicationScoped
public class TicketOrderRepository implements PanacheRepository<TicketOrder> {

    public Optional<TicketOrder> findByCode(String code) {
        return find("code", code).firstResultOptional();
    }

    /** Row-locks the order, so two simultaneous clicks cannot both send the same e-mail. */
    public Optional<TicketOrder> findByCodeForUpdate(String code) {
        return find("code", code).withLock(LockModeType.PESSIMISTIC_WRITE).firstResultOptional();
    }

    public Optional<TicketOrder> findByIdempotencyKey(String key) {
        return find("idempotencyKey", key).firstResultOptional();
    }

    public boolean existsByCode(String code) {
        return count("code", code) > 0;
    }

    /** Tickets held by all non-cancelled orders of a category, verified or not. */
    public int activeQuantity(TicketType type) {
        return getEntityManager().createQuery("""
                select coalesce(sum(o.qty), 0) from TicketOrder o
                where o.category.type = :type and o.status <> :cancelled""", Long.class)
            .setParameter("type", type)
            .setParameter("cancelled", OrderStatus.CANCELLED)
            .getSingleResult().intValue();
    }

    /** Every order (sample bookings included) with its seats, oldest first. */
    public List<TicketOrder> findAllWithSeats() {
        return getEntityManager().createQuery("""
                select distinct o from TicketOrder o join fetch o.category
                left join fetch o.seats s left join fetch s.table
                order by o.id""", TicketOrder.class)
            .getResultList();
    }

    /** Booking numbers of unpaid, not cancelled orders placed before the given time, oldest first. */
    public List<String> findUnpaidCodesReservedBefore(Instant before) {
        return getEntityManager().createQuery("""
                select o.code from TicketOrder o
                where o.status in :unpaid and o.createdAt < :before order by o.id""", String.class)
            .setParameter("unpaid", List.of(OrderStatus.EMAIL, OrderStatus.PAYMENT))
            .setParameter("before", before)
            .getResultList();
    }

    /** The given orders, oldest first. */
    public List<TicketOrder> findPublicByCodes(Collection<String> codes) {
        if (codes.isEmpty()) {
            return List.of();
        }
        return list("code in ?1 order by id", codes);
    }
}
