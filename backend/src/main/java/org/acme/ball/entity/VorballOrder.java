package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

/**
 * An order for the Vorball at the Empire: physical cards only (no digital ticket, no QR code), picked
 * up at HTL Leonding after payment. The e-mail address is confirmed by a link before the payment
 * details are sent. Completely separate from the Maturaball's {@link TicketOrder}:
 * its own stock (event 1000 / season 500), prices and revenue. Every non-cancelled order holds its cards.
 */
@Entity
@Table(name = "vorball_order")
public class VorballOrder extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    /** Public order number and Verwendungszweck, e.g. {@code VORBALL-2026-7K3QX9}. */
    @Column(name = "reference_code", nullable = false, unique = true, length = 40)
    public String referenceCode;

    @Column(name = "first_name", nullable = false, length = 60)
    public String firstName;

    @Column(name = "last_name", nullable = false, length = 60)
    public String lastName;

    /** Lower case. */
    @Column(nullable = false, length = 180)
    public String email;

    @Column(name = "quantity_event", nullable = false)
    public int quantityEvent;

    @Column(name = "quantity_season", nullable = false)
    public int quantitySeason;

    /** Prices at the time of the order (server-side, from {@code ball.vorball.*}). */
    @Column(name = "unit_price_event", nullable = false, precision = 10, scale = 2)
    public BigDecimal unitPriceEvent;

    @Column(name = "unit_price_season", nullable = false, precision = 10, scale = 2)
    public BigDecimal unitPriceSeason;

    @Column(name = "total_amount", nullable = false, precision = 10, scale = 2)
    public BigDecimal totalAmount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public VorballOrderStatus status;

    /** The physical cards were handed out at HTL Leonding. */
    @Column(name = "picked_up", nullable = false)
    public boolean pickedUp;

    @Column(name = "picked_up_at")
    public Instant pickedUpAt;

    @Column(name = "paid_at")
    public Instant paidAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method", length = 20)
    public PaymentMethod paymentMethod;

    @Column(name = "cancelled_at")
    public Instant cancelledAt;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "idempotency_key", unique = true, length = 100)
    public String idempotencyKey;

    /**
     * Secret of the confirmation link in the first mail ({@code #vorball?confirm=<ref>&t=<token>}). Never in
     * an API response: only whoever reads the mail can confirm the address.
     */
    @Column(name = "access_token", length = 36)
    public String accessToken;

    /** When the buyer confirmed the e-mail address (then the payment mail is sent). */
    @Column(name = "email_confirmed_at")
    public Instant emailConfirmedAt;

    public int quantity() {
        return quantityEvent + quantitySeason;
    }

    public String fullName() {
        return firstName + " " + lastName;
    }
}
