package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.acme.ball.entity.MailKind;
import org.acme.ball.entity.SentMail;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.repository.SentMailRepository;

/**
 * The app's e-mails: renders them ({@link MailTemplates}), sends them ({@link MailDeliveryService})
 * and logs each one as a {@link SentMail}. Sending happens inside the caller's transaction, so a
 * failed mail rolls back the step that triggered it. The order confirmation mail is the exception:
 * it is sent after the order is committed (see {@code OrderService.create}).
 */
@ApplicationScoped
public class MailService {

    private final SentMailRepository mails;
    private final MailTemplates templates;
    private final MailDeliveryService delivery;

    public MailService(SentMailRepository mails, MailTemplates templates, MailDeliveryService delivery) {
        this.mails = mails;
        this.templates = templates;
        this.delivery = delivery;
    }

    /** Mail 1 (double opt-in), rendered inside the order's transaction and sent after its commit. */
    public MailTemplates.Content prepareVerification(TicketOrder order) {
        MailTemplates.Content content = templates.verification(order);
        log(MailKind.VERIFY, content.subject(), order.email, null, order);
        return content;
    }

    /** Mail 2: invoice with the bank-transfer details. */
    public void sendPaymentDetails(TicketOrder order) {
        MailTemplates.Content content = templates.paymentDetails(order);
        log(MailKind.PAYMENT, content.subject(), order.email, null, order);
        delivery.send(order.email, content);
    }

    /** Mail 3: the tickets with one QR code each. */
    public void sendTickets(TicketOrder order) {
        MailTemplates.Content content = templates.tickets(order);
        log(MailKind.TICKETS, content.subject(), order.email, null, order);
        delivery.send(order.email, content);
    }

    /** Login link for the school account; the mail's id is the link's secret. */
    public void sendLoginLink(String name, String email) {
        SentMail mail = log(MailKind.LOGIN, MailTemplates.LOGIN_SUBJECT, email, name, null);
        mails.flush(); // assigns the id
        delivery.send(email, templates.login(name, mail.id.toString()));
    }

    public Optional<SentMail> findLoginMail(String id) {
        return parse(id).flatMap(mails::findByIdOptional).filter(m -> m.kind == MailKind.LOGIN);
    }

    private SentMail log(MailKind kind, String subject, String email, String name, TicketOrder order) {
        SentMail mail = new SentMail();
        mail.kind = kind;
        mail.subject = subject;
        mail.email = email;
        mail.name = name;
        mail.order = order;
        mail.createdAt = Instant.now();
        mails.persist(mail);
        return mail;
    }

    private static Optional<UUID> parse(String id) {
        try {
            return Optional.of(UUID.fromString(Objects.requireNonNull(id)));
        } catch (IllegalArgumentException | NullPointerException e) {
            return Optional.empty();
        }
    }
}
