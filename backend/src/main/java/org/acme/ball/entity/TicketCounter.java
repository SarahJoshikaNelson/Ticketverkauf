package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * The next free ticket number (single row, id 1, seeded by import.sql). Issuing tickets row-locks
 * it, so numbers are consecutive and gap-free even when two orders are marked paid at once; a
 * rolled-back payment (e.g. the ticket mail failed) also rolls the counter back.
 */
@Entity
@Table(name = "ticket_counter")
public class TicketCounter extends PanacheEntityBase {

    public static final long ID = 1L;

    @Id
    public Long id;

    @Column(name = "next_number", nullable = false)
    public int nextNumber;
}
