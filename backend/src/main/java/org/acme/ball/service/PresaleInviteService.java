package org.acme.ball.service;

import io.quarkus.logging.Log;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.acme.ball.dto.PresaleInviteResultDto;
import org.acme.ball.dto.PresaleTokenDto;
import org.acme.ball.entity.PresaleToken;
import org.acme.ball.repository.PresaleTokenRepository;

/**
 * Presale invites: one {@link PresaleToken} per e-mail address, sent as a one-time link
 * ({@code #tickets?presale=<token>}). An address that still has an unused token gets the same link
 * again instead of a second one. Each address is its own transaction: a failed mail rolls back only
 * that address's new token, the others are still sent.
 */
@ApplicationScoped
public class PresaleInviteService {

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    /** Separators in the pasted list: new lines, commas, semicolons, spaces. */
    private static final Pattern SEPARATORS = Pattern.compile("[\\s,;]+");
    static final int MAX_PER_REQUEST = 500;

    private final PresaleTokenRepository tokens;
    private final MailService mail;
    private final MailDeliveryService delivery;
    private final MailTemplates templates;

    public PresaleInviteService(PresaleTokenRepository tokens, MailService mail, MailDeliveryService delivery,
                                MailTemplates templates) {
        this.tokens = tokens;
        this.mail = mail;
        this.delivery = delivery;
        this.templates = templates;
    }

    /** Addresses from a list and/or a pasted text (one per line, CSV also works), lower case, unique. */
    static List<String> addresses(List<String> emails, String text) {
        Set<String> out = new LinkedHashSet<>();
        List<String> raw = new ArrayList<>();
        if (emails != null) {
            raw.addAll(emails);
        }
        if (text != null) {
            raw.add(text);
        }
        for (String chunk : raw) {
            if (chunk == null) {
                continue;
            }
            for (String part : SEPARATORS.split(chunk)) {
                // "Name <a@b.at>" or quoted CSV cells
                String e = part.replaceAll("^[<\"']+|[>\"']+$", "").strip().toLowerCase(Locale.ROOT);
                if (!e.isEmpty()) {
                    out.add(e);
                }
            }
        }
        return List.copyOf(out);
    }

    public List<PresaleInviteResultDto> invite(List<String> emails, String text, Instant now) {
        List<String> addresses = addresses(emails, text);
        if (addresses.isEmpty()) {
            throw ApiException.badRequest("NO_EMAILS", "Bitte füge mindestens eine E-Mail-Adresse ein.");
        }
        if (addresses.size() > MAX_PER_REQUEST) {
            throw ApiException.badRequest("TOO_MANY_EMAILS",
                "Bitte höchstens %d Adressen auf einmal senden.".formatted(MAX_PER_REQUEST));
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
                Log.warnf("Presale-Einladung an %s fehlgeschlagen: %s", address, e.getMessage());
                results.add(new PresaleInviteResultDto(address, "failed", e.getMessage()));
            }
        }
        return results;
    }

    /** {@code true} when an existing unused link was sent again. */
    private boolean inviteOne(String address, Instant now) {
        PresaleToken token = tokens.findUnusedByEmail(address).orElse(null);
        boolean resent = token != null;
        if (token == null) {
            token = new PresaleToken();
            token.email = address;
            token.token = UUID.randomUUID().toString();
            token.createdAt = now;
            tokens.persist(token);
        }
        mail.sendPresaleInvite(address, token.token);
        return resent;
    }

    @Transactional
    public List<PresaleTokenDto> all() {
        return tokens.allNewestFirst().stream()
            .map(t -> new PresaleTokenDto(t.id, t.email, t.token, t.used ? "used" : "unused",
                templates.presaleLink(t.token), Timestamps.format(t.createdAt),
                t.usedAt == null ? null : Timestamps.format(t.usedAt), t.orderCode))
            .toList();
    }
}
