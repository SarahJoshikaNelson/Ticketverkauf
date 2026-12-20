package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Transactional;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.acme.ball.dto.GuestSessionDto;
import org.acme.ball.entity.GuestLoginLink;
import org.acme.ball.entity.GuestSession;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.repository.TicketOrderRepository;

/**
 * Guests without account or password. "Meine Tickets" shows all orders of an e-mail address once the
 * guest proved the address with something that only arrives in that mailbox:
 * <ul>
 *   <li>the 6-digit code from the login mail, typed into the login dialog ({@value #LINK_MINUTES} minutes,
 *       single use, at most {@value #MAX_CODE_ATTEMPTS} wrong tries), or</li>
 *   <li>the one-click link in the same mail ({@code #meine-tickets?login=<token>}), or</li>
 *   <li>the order confirmation link, which carries the order's {@code emailKey} (never sent to the browser
 *       that placed the order, so ordering with someone else's address grants nothing).</li>
 * </ul>
 * Link tokens and session keys are stored only as SHA-256. At most {@value #MAX_LINKS_PER_EMAIL} links
 * per address and {@value #MAX_REQUESTS_PER_IP} requests per IP within 10 minutes.
 */
@ApplicationScoped
public class GuestAuthService {

    static final int LINK_MINUTES = 30;
    static final int MAX_CODE_ATTEMPTS = 5;
    static final int MAX_LINKS_PER_EMAIL = 3;
    static final int MAX_REQUESTS_PER_IP = 10;
    static final Duration WINDOW = Duration.ofMinutes(10);
    static final Duration SESSION_TTL = Duration.ofDays(30);

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();

    private final SecureRandom random = new SecureRandom();
    private final MailService mail;
    private final TicketOrderRepository orders;
    private final Map<String, Window> requestsPerIp = new ConcurrentHashMap<>();

    private static final class Window {
        int count;
        Instant start;
    }

    public GuestAuthService(MailService mail, TicketOrderRepository orders) {
        this.mail = mail;
        this.orders = orders;
    }

    /**
     * E-mails a login code and a one-click link (older ones of the address stop working). A failed mail
     * rolls back.
     */
    @Transactional
    public void requestLink(String name, String email, String clientIp, Instant now) {
        String n = name == null ? "" : name.strip();
        String address = normalise(email);
        if (n.isEmpty() || n.length() > 100) {
            throw ApiException.badRequest("INVALID_NAME", "Bitte gib deinen Namen an.");
        }
        if (address.length() > 180 || !EMAIL.matcher(address).matches()) {
            throw ApiException.badRequest("INVALID_EMAIL", "Bitte gib eine gültige E-Mail-Adresse an.");
        }
        limitIp(clientIp == null ? "unknown" : clientIp, now);
        if (GuestLoginLink.count("email = ?1 and createdAt > ?2", address, now.minus(WINDOW)) >= MAX_LINKS_PER_EMAIL) {
            throw new ApiException(429, "TOO_MANY_LINKS",
                "Wir haben dir gerade schon einen Code geschickt. Bitte schau in dein Postfach (auch im Spam-Ordner) "
                    + "oder versuche es in ein paar Minuten erneut.");
        }
        GuestLoginLink.update("used = true where email = ?1 and used = false", address);
        String token = randomToken();
        String code = String.format("%06d", random.nextInt(1_000_000));
        GuestLoginLink link = new GuestLoginLink();
        link.email = address;
        link.name = n;
        link.tokenHash = sha256Hex(token);
        link.codeHash = codeHash(address, code);
        link.createdAt = now;
        link.expiresAt = now.plus(Duration.ofMinutes(LINK_MINUTES));
        link.persist();
        mail.sendGuestLoginLink(n, address, token, code);
    }

    /**
     * Opens a session from the code typed in the login dialog (401 {@code INVALID_CODE} when wrong,
     * used or expired). Wrong tries are counted even though the request fails; after
     * {@value #MAX_CODE_ATTEMPTS} the code is dead and the guest needs a new one.
     */
    @Transactional(dontRollbackOn = ApiException.class)
    public GuestSessionDto fromCode(String email, String code, Instant now) {
        String address = normalise(email);
        String digits = code == null ? "" : code.replaceAll("\\s", "");
        if (address.isEmpty() || !digits.matches("\\d{6}")) {
            throw invalidCode();
        }
        GuestLoginLink link = GuestLoginLink.<GuestLoginLink>find(
                "email = ?1 and used = false and expiresAt > ?2 order by createdAt desc", address, now)
            .withLock(LockModeType.PESSIMISTIC_WRITE) // parallel wrong guesses must all count
            .firstResultOptional()
            .filter(l -> l.attempts < MAX_CODE_ATTEMPTS)
            .orElseThrow(GuestAuthService::invalidCode);
        if (!MessageDigest.isEqual(link.codeHash.getBytes(StandardCharsets.UTF_8),
                codeHash(address, digits).getBytes(StandardCharsets.UTF_8))) {
            link.attempts++;
            if (link.attempts >= MAX_CODE_ATTEMPTS) {
                link.used = true;
            }
            throw invalidCode();
        }
        link.used = true;
        return newSession(link.email, link.name, now);
    }

    /** Opens a session from a login link (401 {@code INVALID_LINK} when unknown, used or expired). */
    @Transactional
    public GuestSessionDto fromLink(String token, Instant now) {
        if (token == null || token.isBlank() || token.length() > 100) {
            throw invalidLink();
        }
        GuestLoginLink link = GuestLoginLink.<GuestLoginLink>find("tokenHash", sha256Hex(token)).firstResultOptional()
            .filter(l -> !l.used && now.isBefore(l.expiresAt))
            .orElseThrow(GuestAuthService::invalidLink);
        link.used = true;
        return newSession(link.email, link.name, now);
    }

    /** Opens a session from the order confirmation link (its e-mail key proves the address). */
    @Transactional
    public GuestSessionDto fromOrder(String orderId, String key, Instant now) {
        TicketOrder order = orders.findByCode(orderId == null ? "" : orderId.strip().toUpperCase(Locale.ROOT))
            .filter(o -> key != null && o.emailKey != null && MessageDigest.isEqual(
                key.getBytes(StandardCharsets.UTF_8), o.emailKey.getBytes(StandardCharsets.UTF_8)))
            .orElseThrow(GuestAuthService::invalidLink);
        return newSession(normalise(order.email), order.name, now);
    }

    @Transactional
    public void logout(String token) {
        if (token != null && !token.isBlank()) {
            GuestSession.delete("tokenHash", sha256Hex(token));
        }
    }

    /** The confirmed address of a valid, unexpired session key. */
    @Transactional
    public Optional<GuestRef> resolve(String token, Instant now) {
        if (token == null || token.isBlank() || token.length() > 100) {
            return Optional.empty();
        }
        return GuestSession.<GuestSession>find("tokenHash", sha256Hex(token)).firstResultOptional()
            .filter(s -> now.isBefore(s.expiresAt))
            .map(s -> new GuestRef(s.email, s.name));
    }

    /** Test support. */
    public void clearRateLimits() {
        requestsPerIp.clear();
    }

    private GuestSessionDto newSession(String email, String name, Instant now) {
        String token = randomToken();
        GuestSession session = new GuestSession();
        session.email = email;
        session.name = name;
        session.tokenHash = sha256Hex(token);
        session.expiresAt = now.plus(SESSION_TTL);
        session.persist();
        return new GuestSessionDto(token, name, email, Timestamps.format(session.expiresAt));
    }

    private void limitIp(String ip, Instant now) {
        synchronized (requestsPerIp) {
            Window w = requestsPerIp.computeIfAbsent(ip, k -> new Window());
            if (w.start == null || !now.isBefore(w.start.plus(WINDOW))) {
                w.start = now;
                w.count = 0;
            }
            if (++w.count > MAX_REQUESTS_PER_IP) {
                throw new ApiException(429, "TOO_MANY_LINKS", "Zu viele Anfragen. Bitte versuche es in ein paar Minuten erneut.");
            }
        }
    }

    private String randomToken() {
        byte[] key = new byte[32];
        random.nextBytes(key);
        return B64.encodeToString(key);
    }

    private static ApiException invalidCode() {
        return ApiException.unauthorized("INVALID_CODE", "Falscher oder abgelaufener Code. Bitte versuche es erneut.");
    }

    private static String codeHash(String address, String code) {
        return sha256Hex(address + ":" + code);
    }

    private static ApiException invalidLink() {
        return ApiException.unauthorized("INVALID_LINK",
            "Dieser Link ist abgelaufen oder wurde schon verwendet. Fordere einfach einen neuen an.");
    }

    static String normalise(String email) {
        return email == null ? "" : email.strip().toLowerCase(Locale.ROOT);
    }

    private static String sha256Hex(String value) {
        try {
            return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
