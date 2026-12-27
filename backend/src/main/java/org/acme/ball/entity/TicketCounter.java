package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * The next free ticket number of one number range: {@link #DIGITAL} (digital-only orders) and
 * {@link #PRINTED} (orders with printed ball cards, numbered like the print shop's cards). The rows
 * are created on first use (see {@code TicketRepository.lockCounter}). Issuing tickets row-locks the
 * row, so numbers are consecutive and unique even when two orders are marked paid at once; a
 * rolled-back payment (e.g. the ticket mail failed) also rolls the counter back.
 */
@Entity
@Table(name = "ticket_counter")
public class TicketCounter extends PanacheEntityBase {

    public static final long DIGITAL = 1L;
    public static final long PRINTED = 2L;

    @Id
    public Long id;

    @Column(name = "next_number", nullable = false)
    public int nextNumber;
}
