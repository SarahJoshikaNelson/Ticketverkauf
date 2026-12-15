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
import java.time.Instant;

/** A school account, created on the first confirmed login link (or seeded, for the committee). */
@Entity
@Table(name = "app_user")
public class AppUser extends PanacheEntityBase {

    /** Identity column: seed rows use ids below 1000, generated rows start at 1000 (see import.sql). */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(nullable = false, unique = true, length = 180)
    public String email;

    @Column(nullable = false, length = 100)
    public String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public UserRole role;

    /** Student of the graduating class (see {@code ball.graduating-enrollment-year}). */
    @Column(name = "graduating_class", nullable = false)
    public boolean graduatingClass;

    /** Last confirmed login link. {@code null} for seeded accounts that never logged in. */
    @Column(name = "last_login_at")
    public Instant lastLoginAt;
}
