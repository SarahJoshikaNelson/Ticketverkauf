package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.acme.ball.entity.Seat;
import org.acme.ball.entity.SeatStatus;
import org.acme.ball.entity.TicketOrder;

@ApplicationScoped
public class SeatRepository implements PanacheRepository<Seat> {

    /**
     * The id of the seat at a position. Only the id is read, so no unlocked entity enters the
     * persistence context before {@link #lockAll} loads it with its row lock.
     */
    public Optional<Long> findIdAt(int hallIndex, int tableNumber, int seatNumber) {
        return getEntityManager().createQuery("""
                select s.id from Seat s
                where s.table.hallIndex = :hall and s.table.tableNumber = :table and s.seatNumber = :seat""",
                Long.class)
            .setParameter("hall", hallIndex)
            .setParameter("table", tableNumber)
            .setParameter("seat", seatNumber)
            .getResultStream().findFirst();
    }

    /** Row-locks the given seats in id order (a fixed order, so two bookings cannot deadlock). */
    public List<Seat> lockAll(Collection<Long> ids) {
        return find("id in ?1", Sort.by("id"), ids).withLock(LockModeType.PESSIMISTIC_WRITE).list();
    }

    /**
     * Seats that are booked, reserved (not expired) or held by another browser session (hold not
     * expired), with their tables. The caller's own holds ({@code clientToken}) are not included.
     */
    public List<Seat> findOccupied(Instant now, String clientToken) {
        return getEntityManager().createQuery("""
                select s from Seat s join fetch s.table t
                where s.status = :booked or (s.status = :reserved and s.reservedUntil > :now)
                   or (s.holdToken is not null and s.holdExpiresAt > :now and s.holdToken <> :client)
                order by t.hallIndex, t.tableNumber, s.seatNumber""", Seat.class)
            .setParameter("booked", SeatStatus.BOOKED)
            .setParameter("reserved", SeatStatus.RESERVED)
            .setParameter("now", now)
            .setParameter("client", clientToken == null ? "" : clientToken)
            .getResultList();
    }

    /** Seats held by a browser session, row-locked in id order. */
    public List<Seat> lockHeldBy(String clientToken) {
        return find("holdToken", Sort.by("id"), clientToken).withLock(LockModeType.PESSIMISTIC_WRITE).list();
    }

    public List<Seat> findExpiredReservations(Instant now) {
        return find("status = ?1 and reservedUntil <= ?2", Sort.by("id"), SeatStatus.RESERVED, now)
            .withLock(LockModeType.PESSIMISTIC_WRITE).list();
    }

    public List<Seat> findHeldBy(TicketOrder order) {
        return list("heldBy", Sort.by("id"), order);
    }

    public int maxSeatNumber() {
        return getEntityManager()
            .createQuery("select coalesce(max(s.seatNumber), 0) from Seat s", Integer.class)
            .getSingleResult();
    }
}
