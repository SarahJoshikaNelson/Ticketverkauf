package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;

/**
 * One admission ticket, issued when its order is paid. It has two identities: the readable,
 * consecutive {@code ticketNumber} ({@code 000001}…, see TicketService) printed on the ticket and the printed ball
 * card, and the random {@code qrToken} (UUID), which is the only thing the QR code contains, so a
 * valid code cannot be guessed from a ticket number. A ticket gets in once: the first scan at the
 * entrance stamps {@code checkedInAt}.
 */
@Entity
@Table(name = "ticket", uniqueConstraints = @UniqueConstraint(columnNames = {"order_id", "position"}))
public class Ticket extends PanacheEntityBase {

    /** Identity column: generated rows start at 1000 (see import.sql). */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(name = "ticket_number", nullable = false, unique = true, length = 12)
    public String ticketNumber;

    @Column(name = "qr_token", nullable = false, unique = true, length = 36)
    public String qrToken;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "order_id")
    public TicketOrder order;

    /** 1-based position within the order; for seated orders the ticket belongs to the n-th seat. */
    @Column(nullable = false)
    public int position;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public TicketType category;

    /** Hall, table and seat of a seated ticket; {@code null} for standard tickets. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "seat_id")
    public Seat seat;

    /** Whether a printed ball card (+ surcharge) belongs to this ticket; it shares the same identity. */
    @Column(name = "printed_ticket", nullable = false)
    public boolean printedTicket;

    /** When the ticket was scanned in at the entrance; {@code null} until then. */
    @Column(name = "checked_in_at")
    public Instant checkedInAt;
}
