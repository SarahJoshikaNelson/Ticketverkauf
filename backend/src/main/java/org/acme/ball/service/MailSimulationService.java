package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.acme.ball.dto.MailDto;
import org.acme.ball.entity.MailKind;
import org.acme.ball.entity.SimulatedMail;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.repository.SimulatedMailRepository;

/** Stores the e-mails the app would send. The frontend shows them in its demo inbox. */
@ApplicationScoped
public class MailSimulationService {

    private final SimulatedMailRepository mails;

    public MailSimulationService(SimulatedMailRepository mails) {
        this.mails = mails;
    }

    public SimulatedMail sendVerification(TicketOrder order) {
        return send(MailKind.VERIFY, order.email, null, order);
    }

    public SimulatedMail sendPaymentDetails(TicketOrder order) {
        return send(MailKind.PAYMENT, order.email, null, order);
    }

    public SimulatedMail sendLoginLink(String name, String email) {
        return send(MailKind.LOGIN, email, name, null);
    }

    public Optional<SimulatedMail> findLoginMail(String id) {
        return parse(id).flatMap(mails::findByIdOptional).filter(m -> m.kind == MailKind.LOGIN);
    }

    /** Mails addressed by their own id (login links) or by the order they belong to. */
    @Transactional
    public List<MailDto> inbox(List<String> ids, List<String> orderCodes) {
        List<UUID> uuids = ids.stream().map(MailSimulationService::parse).flatMap(Optional::stream).toList();
        return mails.findByIdsOrOrderCodes(uuids, orderCodes).stream().map(MailSimulationService::toDto).toList();
    }

    public static MailDto toDto(SimulatedMail m) {
        return new MailDto(m.id.toString(), m.kind, m.email, m.name, m.order == null ? null : m.order.code,
            Timestamps.format(m.createdAt), m.used);
    }

    private SimulatedMail send(MailKind kind, String email, String name, TicketOrder order) {
        SimulatedMail mail = new SimulatedMail();
        mail.kind = kind;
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
