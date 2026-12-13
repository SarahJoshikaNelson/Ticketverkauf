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

/** A bookable ticket type with its price and quota. Seeded from {@code import.sql}. */
@Entity
@Table(name = "ticket_category")
public class TicketCategory extends PanacheEntityBase {

    /** Identity column: seed rows use ids below 1000, generated rows start at 1000 (see import.sql). */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, unique = true, length = 20)
    public TicketType type;

    @Column(nullable = false, length = 60)
    public String name;

    /** Price per ticket in euros. */
    @Column(nullable = false, precision = 10, scale = 2)
    public BigDecimal price;

    /** Total number of tickets of this category that can be sold. */
    @Column(nullable = false)
    public int quota;
}
