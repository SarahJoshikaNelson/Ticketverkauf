package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * A booking of standard tickets ({@link #standingQty}), seats ({@link #seats}) or both at once.
 * {@code code} is the public booking number (e.g. {@code BALL-1A2B3C4D}); the numeric
 * {@code id} stays internal. {@code seats} keeps the booked positions even after cancellation, while
 * {@link Seat#heldBy} says who holds a seat right now.
 */
@Entity
@Table(name = "ticket_order")
public class TicketOrder extends PanacheEntityBase {

    /** Identity column: seed rows use ids below 1000, generated rows start at 1000 (see import.sql). */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(nullable = false, unique = true, length = 20)
    public String code;

    /**
     * Secret for public access to this order (order page, QR codes, e-mail links, "Meine Tickets" in
     * the buyer's browser). The booking number alone is not enough to read an order.
     */
    @Column(name = "access_token", nullable = false, unique = true, length = 36)
    public String accessToken;

    /**
     * Secret that only travels in the confirmation e-mail ({@code &k=}), never to the browser that
     * placed the order. Clicking the link proves the guest owns the address ("Meine Tickets").
     */
    @Column(name = "email_key", nullable = false, length = 36)
    public String emailKey;

    @Column(nullable = false, length = 100)
    public String name;

    @Column(nullable = false, length = 180)
    public String email;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public BookingMode mode;

    /** All tickets of the order: {@link #standingQty} + {@link #seatedQty}. */
    @Column(nullable = false)
    public int qty;

    /** Standard tickets (admission without a seat). */
    @Column(name = "standing_qty", nullable = false)
    public int standingQty;

    /** Seat tickets, one per entry of {@link #seats}. */
    @Column(name = "seated_qty", nullable = false)
    public int seatedQty;

    /** Total in euros: ticket prices (regular and student) plus {@link #printFee}, fixed when the order is placed. */
    @Column(nullable = false, precision = 10, scale = 2)
    public BigDecimal amount;

    /** Printed tickets to pick up, in addition to the digital ones (surcharge per ticket). */
    @Column(nullable = false)
    public boolean printed;

    /** Surcharge for the printed tickets (fee × quantity), included in {@link #amount}; 0 without. */
    @Column(name = "print_fee", nullable = false, precision = 10, scale = 2)
    public BigDecimal printFee = BigDecimal.ZERO;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public OrderStatus status;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    /** When an admin recorded the payment. */
    @Column(name = "paid_at")
    public Instant paidAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method", length = 20)
    public PaymentMethod paymentMethod;

    /** Set when the order was cancelled because its seat reservation expired. */
    @Column(name = "hold_expired", nullable = false)
    public boolean holdExpired;

    @Column(name = "idempotency_key", unique = true, length = 100)
    public String idempotencyKey;

    /** Bank-transfer reference, generated when the e-mail address is confirmed. */
    @Column(name = "payment_reference", unique = true, length = 40)
    public String paymentReference;

    /** Keycloak account ({@code sub}) the order was placed with ({@link BookingMode#STUDENT} only). */
    @Column(name = "keycloak_subject", length = 100)
    public String keycloakSubject;


    /** Regular price per standard ticket when the order was placed; {@code null} without standard tickets. */
    @Column(name = "standing_unit_price", precision = 10, scale = 2)
    public BigDecimal standingUnitPrice;

    /** Seat surcharges of all seats (sum of {@link #seatLines}), fixed when the order was placed; 0 without. */
    @Column(name = "seated_amount", precision = 10, scale = 2)
    public BigDecimal seatedAmount;

    /** Seats per hall with the surcharge per seat at the time of the order. */
    @ElementCollection
    @CollectionTable(name = "ticket_order_seat_line", joinColumns = @JoinColumn(name = "order_id"))
    @OrderColumn(name = "line_index")
    public List<SeatLine> seatLines = new ArrayList<>();

    /**
     * Standard tickets at the student price (0 or 1, counted in {@link #standingQty}; at most one per
     * Keycloak account across active orders).
     */
    @Column(name = "student_tickets", nullable = false)
    public int studentTickets;

    /** Student price per ticket when the order was placed; {@code null} without a student ticket. */
    @Column(name = "student_unit_price", precision = 10, scale = 2)
    public BigDecimal studentUnitPrice;

    @ManyToMany
    @JoinTable(name = "order_seat", joinColumns = @JoinColumn(name = "order_id"),
        inverseJoinColumns = @JoinColumn(name = "seat_id"))
    @OrderBy("id")
    public List<Seat> seats = new ArrayList<>();

    public boolean hasSeats() {
        return seatedQty > 0;
    }

    /**
     * Physical / digital cards of the order: one per admission ticket, the seats attached to them; seats
     * beyond the tickets get a seat card of their own (no admission).
     */
    public int cards() {
        return Math.max(standingQty, seatedQty);
    }

    public BigDecimal seatedAmountOrZero() {
        return seatedAmount == null ? BigDecimal.ZERO : seatedAmount;
    }
}
