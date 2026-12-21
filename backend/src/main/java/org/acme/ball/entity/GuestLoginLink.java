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
 * A guest login e-mailed to a guest: a 6-digit code to type in the login dialog plus a one-click link
 * ("Meine Tickets"). Single use; both are stored only as hashes. Wrong codes count in {@link #attempts}.
 */
@Entity
@Table(name = "guest_login_link")
public class GuestLoginLink extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    /** Lower case. */
    @Column(nullable = false, length = 180)
    public String email;

    @Column(nullable = false, length = 100)
    public String name;

    @Column(name = "token_hash", nullable = false, unique = true, length = 64)
    public String tokenHash;

    /** SHA-256 of {@code email + ":" + code}. */
    @Column(name = "code_hash", nullable = false, length = 64)
    public String codeHash;

    /** Wrong codes typed for this login; it stops working after {@code GuestAuthService.MAX_CODE_ATTEMPTS}. */
    @Column(nullable = false)
    public int attempts;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "expires_at", nullable = false)
    public Instant expiresAt;

    @Column(nullable = false)
    public boolean used;
}
