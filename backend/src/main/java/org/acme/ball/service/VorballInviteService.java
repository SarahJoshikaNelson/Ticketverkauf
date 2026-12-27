package org.acme.ball.service;

import io.quarkus.logging.Log;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import org.acme.ball.dto.PresaleInviteResultDto;
import org.acme.ball.dto.PresaleTokenDto;
import org.acme.ball.dto.PresaleValidationDto;
import org.acme.ball.entity.VorballInvite;
import org.acme.ball.repository.VorballInviteRepository;

/**
 * Vorball gratis links for the Maturantinnen und Maturanten: one {@link VorballInvite} per address,
 * worth exactly one free Vorball-Ticket ({@code #vorball?gratis=<token>}). Works like the Maturaball
 * presale invites ({@link PresaleInviteService}): an address with an unused link gets the same link
 * again, and each address is its own transaction.
 */
@ApplicationScoped
public class VorballInviteService {

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final VorballInviteRepository invites;
    private final MailService mail;
    private final MailDeliveryService delivery;
    private final MailTemplates templates;

    public VorballInviteService(VorballInviteRepository invites, MailService mail, MailDeliveryService delivery,
                                MailTemplates templates) {
        this.invites = invites;
        this.mail = mail;
        this.delivery = delivery;
        this.templates = templates;
    }

    public List<PresaleInviteResultDto> invite(List<String> emails, String text, Instant now) {
        List<String> addresses = PresaleInviteService.addresses(emails, text);
        if (addresses.isEmpty()) {
            throw ApiException.badRequest("NO_EMAILS", "Bitte füge mindestens eine E-Mail-Adresse ein.");
        }
        if (addresses.size() > PresaleInviteService.MAX_PER_REQUEST) {
            throw ApiException.badRequest("TOO_MANY_EMAILS",
                "Bitte höchstens %d Adressen auf einmal senden.".formatted(PresaleInviteService.MAX_PER_REQUEST));
        }
        delivery.requireReady();
        List<PresaleInviteResultDto> results = new ArrayList<>();
        for (String address : addresses) {
            if (address.length() > 180 || !EMAIL.matcher(address).matches()) {
                results.add(new PresaleInviteResultDto(address, "invalid", "Keine gültige E-Mail-Adresse."));
                continue;
            }
            try {
                boolean resent = QuarkusTransaction.requiringNew().call(() -> inviteOne(address, now));
                results.add(new PresaleInviteResultDto(address, resent ? "resent" : "sent", null));
            } catch (MailDeliveryException e) {
                Log.warnf("Vorball-Gratis-Link an %s fehlgeschlagen: %s", address, e.getMessage());
                results.add(new PresaleInviteResultDto(address, "failed", e.getMessage()));
            }
        }
        return results;
    }

    /** {@code true} when an existing unused link was sent again. */
    private boolean inviteOne(String address, Instant now) {
        VorballInvite invite = invites.findUnusedByEmail(address).orElse(null);
        boolean resent = invite != null;
        if (invite == null) {
            invite = new VorballInvite();
            invite.email = address;
            invite.token = UUID.randomUUID().toString();
            invite.createdAt = now;
            invites.persist(invite);
        }
        mail.sendVorballInvite(address, invite.token);
        return resent;
    }

    @Transactional
    public List<PresaleTokenDto> all() {
        return invites.allNewestFirst().stream()
            .map(t -> new PresaleTokenDto(t.id, t.email, t.token, t.used ? "used" : "unused",
                templates.vorballInviteLink(t.token), Timestamps.format(t.createdAt),
                t.usedAt == null ? null : Timestamps.format(t.usedAt), t.orderCode))
            .toList();
    }

    /** Public check of a link, without using it up. */
    @Transactional
    public PresaleValidationDto validate(String token) {
        if (token == null || token.isBlank()) {
            return new PresaleValidationDto(false, null, false);
        }
        return invites.findByToken(token.strip())
            .map(t -> new PresaleValidationDto(!t.used, t.email, t.used))
            .orElse(new PresaleValidationDto(false, null, false));
    }
}
