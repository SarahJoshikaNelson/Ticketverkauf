package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import java.time.Instant;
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
        log(MailKind.VERIFY, content.subject(), order.email, order);
        return content;
    }

    /** Mail 2: invoice with the bank-transfer details. */
    public void sendPaymentDetails(TicketOrder order) {
        MailTemplates.Content content = templates.paymentDetails(order);
        log(MailKind.PAYMENT, content.subject(), order.email, order);
        delivery.send(order.email, content);
    }

    /** Mail 3: the tickets with one QR code each. */
    public void sendTickets(TicketOrder order) {
        MailTemplates.Content content = templates.tickets(order);
        log(MailKind.TICKETS, content.subject(), order.email, order);
        delivery.send(order.email, content);
    }

    /** Guest login: the 6-digit code plus a one-click link to "Meine Tickets" (no order attached). */
    public void sendGuestLoginLink(String name, String email, String token, String code) {
        MailTemplates.Content content = templates.guestLoginLink(name, token, code);
        log(MailKind.GUEST_LINK, content.subject(), email, null);
        delivery.send(email, content);
    }

    /** Presale invite for a Maturant:in: the one-time link to the ticket shop (no order attached). */
    public void sendPresaleInvite(String email, String token) {
        MailTemplates.Content content = templates.presaleInvite(token);
        log(MailKind.PRESALE_INVITE, content.subject(), email, null);
        delivery.send(email, content);
    }

    private SentMail log(MailKind kind, String subject, String email, TicketOrder order) {
        SentMail mail = new SentMail();
        mail.kind = kind;
        mail.subject = subject;
        mail.email = email;
        mail.order = order;
        mail.createdAt = Instant.now();
        mails.persist(mail);
        return mail;
    }

}
