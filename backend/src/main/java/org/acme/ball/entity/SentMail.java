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
import java.time.Instant;
import java.util.UUID;

/**
 * Log of an e-mail that was sent. For login mails the random UUID is also the secret of the login
 * link ({@code #login/<id>}), so it must not be guessable and is never returned by the API. The random UUID doubles as the
 * secret of a login link, so it must not be guessable.
 */
@Entity
@Table(name = "sent_mail")
public class SentMail extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    public UUID id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public MailKind kind;

    @Column(nullable = false, length = 180)
    public String email;

    @Column(nullable = false, length = 200)
    public String subject;

    /** Recipient name (login mails only). */
    @Column(length = 100)
    public String name;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "order_id")
    public TicketOrder order;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(nullable = false)
    public boolean used;
}
