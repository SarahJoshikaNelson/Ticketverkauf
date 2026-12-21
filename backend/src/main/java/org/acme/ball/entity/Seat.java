package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import jakarta.persistence.Version;
import java.time.Instant;

/**
 * A single seat and its current booking state. {@code heldBy} is the order that currently holds the
 * seat; it is {@code null} while the seat is {@link SeatStatus#FREE}.
 */
@Entity
@Table(name = "seat", uniqueConstraints = @UniqueConstraint(columnNames = {"table_id", "seat_number"}))
public class Seat extends PanacheEntityBase {

    /** Identity column: seed rows use ids below 1000, generated rows start at 1000 (see import.sql). */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "table_id")
    public BallTable table;

    @Column(name = "seat_number", nullable = false)
    public int seatNumber;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public SeatStatus status = SeatStatus.FREE;

    /** End of the hold while the seat is {@link SeatStatus#RESERVED}. */
    @Column(name = "reserved_until")
    public Instant reservedUntil;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "held_by_order_id")
    public TicketOrder heldBy;

    /**
     * Pre-order hold ("Weiter" in the seat plan): the browser session's client token and when the
     * hold ends. An overlay on a {@link SeatStatus#FREE} seat; while active, nobody else can hold
     * or order the seat. Placing the order turns it into a regular reservation.
     */
    @Column(name = "hold_token", length = 64)
    public String holdToken;

    @Column(name = "hold_expires_at")
    public Instant holdExpiresAt;

    /** Optimistic lock: a second guard next to the pessimistic row lock taken while booking. */
    @Version
    public long version;

    public boolean isAvailable(Instant now) {
        return status == SeatStatus.FREE || (status == SeatStatus.RESERVED && !reservedUntil.isAfter(now));
    }

    /** Free (or its reservation ran out) and not held by another browser session right now. */
    public boolean isAvailableFor(String clientToken, Instant now) {
        return isAvailable(now) && !isHeldByOther(clientToken, now);
    }

    public boolean isHeldByOther(String clientToken, Instant now) {
        return holdToken != null && holdExpiresAt != null && holdExpiresAt.isAfter(now)
            && !holdToken.equals(clientToken);
    }

    /** Held by this browser session right now. */
    public boolean isHeldBy(String clientToken, Instant now) {
        return holdToken != null && holdExpiresAt != null && holdExpiresAt.isAfter(now)
            && holdToken.equals(clientToken);
    }

    public void hold(String clientToken, Instant until) {
        holdToken = clientToken;
        holdExpiresAt = until;
    }

    public void clearHold() {
        holdToken = null;
        holdExpiresAt = null;
    }

    public void reserve(TicketOrder order, Instant until) {
        clearHold();
        status = SeatStatus.RESERVED;
        heldBy = order;
        reservedUntil = until;
    }

    public void book() {
        status = SeatStatus.BOOKED;
        reservedUntil = null;
    }

    public void release() {
        status = SeatStatus.FREE;
        heldBy = null;
        reservedUntil = null;
    }
}
