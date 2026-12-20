package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;
import java.time.Instant;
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

    /** Tickets of one kind held by all non-cancelled orders, verified or not (mixed orders count in both). */
    public int activeQuantity(TicketType type) {
        String column = type == TicketType.STANDING ? "standingQty" : "seatedQty";
        return getEntityManager().createQuery(
                "select coalesce(sum(o." + column + "), 0) from TicketOrder o where o.status <> :cancelled",
                Long.class)
            .setParameter("cancelled", OrderStatus.CANCELLED)
            .getSingleResult().intValue();
    }

    /** Every order (sample bookings included) with its seats, oldest first. */
    public List<TicketOrder> findAllWithSeats() {
        return getEntityManager().createQuery("""
                select distinct o from TicketOrder o
                left join fetch o.seats s left join fetch s.table
                order by o.id""", TicketOrder.class)
            .getResultList();
    }

    /** Whether the Keycloak account already has an active (not cancelled) order with the student ticket. */
    public boolean hasActiveStudentDiscount(String keycloakSubject) {
        return count("keycloakSubject = ?1 and studentTickets > 0 and status <> ?2", keycloakSubject,
            OrderStatus.CANCELLED) > 0;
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

    /** All orders of an e-mail address (case-insensitive), newest first. */
    public List<TicketOrder> findByEmail(String email) {
        return list("lower(email) = ?1 order by id desc", email.toLowerCase(java.util.Locale.ROOT));
    }

    /** Orders placed with a Keycloak account, newest first. */
    public List<TicketOrder> findByKeycloakSubject(String subject) {
        return list("keycloakSubject = ?1 order by id desc", subject);
    }

}
