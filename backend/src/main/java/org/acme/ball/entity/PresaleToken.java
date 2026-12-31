package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * A one-time presale invite for one Maturant:in, e-mailed as {@code #tickets?presale=<token>}.
 * While the sale mode is {@code PRESALE}, an order needs an unused token; placing the order marks
 * it used. If the order's confirmation mail fails (the order is discarded), the token is freed again.
 */
@Entity
@Table(name = "presale_token")
public class PresaleToken extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    /** Lower case. */
    @Column(nullable = false, length = 180)
    public String email;

    /** Random UUID, the secret of the link. */
    @Column(nullable = false, unique = true, length = 36)
    public String token;

    @Column(nullable = false)
    public boolean used;

    @Column(name = "used_at")
    public Instant usedAt;

    /** Booking number of the order that used the token. */
    @Column(name = "order_code", length = 20)
    public String orderCode;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;
}
