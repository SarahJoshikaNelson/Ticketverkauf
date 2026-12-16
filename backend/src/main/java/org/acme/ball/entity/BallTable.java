package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * A table in one of the halls. {@code hallIndex} is 0-based; {@code tableNumber} is the venue's
 * table number (Palais seat plans). Seats are numbered from 1, clockwise from the top-left: first
 * the top side left to right, then the right side, the bottom side right to left, the left side.
 */
@Entity
@Table(name = "ball_table", uniqueConstraints = @UniqueConstraint(columnNames = {"hall_index", "table_number"}))
public class BallTable extends PanacheEntityBase {

    /** Identity column: seed rows use ids below 1000, generated rows start at 1000 (see import.sql). */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(name = "hall_index", nullable = false)
    public int hallIndex;

    @Column(name = "hall_name", nullable = false, length = 60)
    public String hallName;

    @Column(name = "table_number", nullable = false)
    public int tableNumber;

    /** Shown instead of "Tisch n", e.g. "Lehrertisch". */
    @Column(length = 60)
    public String label;

    /** False for tables that are not sold (e.g. the teachers' table); they have no seat rows. */
    @Column(nullable = false)
    public boolean sellable;

    /** Centre of the table in the hall plan, in seat widths. */
    @Column(name = "pos_x", nullable = false)
    public double posX;

    @Column(name = "pos_y", nullable = false)
    public double posY;

    /** Clockwise rotation of the table in degrees. */
    @Column(nullable = false)
    public int rotation;

    @Column(name = "seats_top", nullable = false)
    public int seatsTop;

    @Column(name = "seats_right", nullable = false)
    public int seatsRight;

    @Column(name = "seats_bottom", nullable = false)
    public int seatsBottom;

    @Column(name = "seats_left", nullable = false)
    public int seatsLeft;
}
