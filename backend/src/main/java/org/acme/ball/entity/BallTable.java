package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/** A table in one of the halls. {@code hallIndex} is 0-based, {@code tableNumber} 1-based. */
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
}
