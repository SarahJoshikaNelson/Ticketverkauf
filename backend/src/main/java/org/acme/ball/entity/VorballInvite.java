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
 * A one-time gratis link for the Vorball, one per Maturant:in, e-mailed as {@code #vorball?gratis=<token>}.
 * It is worth exactly one free Vorball-Ticket (event card); the order marks it used. Cancelling that
 * order (or a failed confirmation mail) frees it again. Separate from the Maturaball's {@link PresaleToken}.
 */
@Entity
@Table(name = "vorball_invite")
public class VorballInvite extends PanacheEntityBase {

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

    /** Reference code of the free Vorball order. */
    @Column(name = "order_code", length = 40)
    public String orderCode;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;
}
