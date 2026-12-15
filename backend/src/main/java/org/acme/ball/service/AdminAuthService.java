package org.acme.ball.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.quarkus.logging.Log;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.AdminTokenDto;

/**
 * Password login for the admin area with standard JWTs (RFC 7519, HS256).
 *
 * <p>The password ({@code ball.admin-password}) is compared in constant time; after
 * {@value #MAX_FAILURES} wrong attempts an IP is locked out for 5 minutes. A login returns a JWT
 * with {@code sub=admin}, {@code role=ADMIN}, {@code iat}, {@code exp} (30 minutes), a unique
 * {@code jti} and the login session id {@code sid}. {@link #refresh} swaps a still valid JWT for one
 * with a fresh 30 minutes (same {@code sid}); {@link #logout} blacklists the {@code jti} and the
 * whole {@code sid}, so tokens refreshed earlier in that session die too.
 *
 * <p>The HMAC secret is derived from the admin password and a random value per start: changing the
 * password or restarting the backend invalidates every token, and the in-memory blacklist cannot be
 * bypassed by a restart.
 */
@ApplicationScoped
public class AdminAuthService {

    static final Duration TOKEN_TTL = Duration.ofMinutes(30);
    static final int MAX_FAILURES = 5;
    static final Duration LOCKOUT = Duration.ofMinutes(5);

    private static final String HEADER_JSON = "{\"alg\":\"HS256\",\"typ\":\"JWT\"}";
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64_DECODE = Base64.getUrlDecoder();

    /** Verified claims of an admin JWT. */
    public record Claims(String jti, String sid, Instant issuedAt, Instant expiresAt) {
    }

    private final BallConfig config;
    private final ObjectMapper json;
    private final SecureRandom random = new SecureRandom();
    private final byte[] startSalt = new byte[32];
    /** Failed attempts per client IP. */
    private final Map<String, Attempts> attempts = new ConcurrentHashMap<>();
    /** Blacklisted {@code jti}s and {@code sid}s, each until its latest possible expiry. */
    private final Map<String, Instant> revoked = new ConcurrentHashMap<>();

    private static final class Attempts {
        int failures;
        Instant windowStart;
        Instant lockedUntil;
    }

    public AdminAuthService(BallConfig config, ObjectMapper json) {
        this.config = config;
        this.json = json;
        random.nextBytes(startSalt);
    }

    void logStatus(@Observes StartupEvent event) {
        if (password().isEmpty()) {
            Log.warn("ADMIN_PASSWORD ist nicht gesetzt: Der Admin-Bereich bleibt gesperrt. "
                + "Trage das Passwort in backend/.env ein (siehe backend/.env.example) und starte das Backend neu.");
        }
    }

    /** Checks the password for the given client IP and returns a fresh JWT. */
    public AdminTokenDto login(String password, String clientIp, Instant now) {
        String configured = configuredPassword();
        String ip = clientIp == null ? "unknown" : clientIp;
        synchronized (attempts) {
            purge(now);
            Attempts a = attempts.get(ip);
            if (a != null && a.lockedUntil != null && now.isBefore(a.lockedUntil)) {
                throw locked(a.lockedUntil, now);
            }
            if (!matches(password, configured)) {
                a = attempts.computeIfAbsent(ip, k -> new Attempts());
                if (a.windowStart == null || !now.isBefore(a.windowStart.plus(LOCKOUT))) {
                    a.failures = 0;
                    a.windowStart = now;
                }
                a.failures++;
                if (a.failures >= MAX_FAILURES) {
                    a.lockedUntil = now.plus(LOCKOUT);
                    a.failures = 0;
                    a.windowStart = null;
                    throw locked(a.lockedUntil, now);
                }
                throw ApiException.unauthorized("WRONG_PASSWORD", "Falsches Passwort.");
            }
            attempts.remove(ip);
        }
        return issue(UUID.randomUUID().toString(), now);
    }

    /** Sliding expiration: a still valid JWT for a new one with a fresh 30 minutes, same session. */
    public AdminTokenDto refresh(String token, Instant now) {
        Claims claims = verify(token, now)
            .orElseThrow(() -> ApiException.unauthorized("UNAUTHORIZED", "Bitte melde dich im Admin-Bereich an."));
        return issue(claims.sid(), now);
    }

    /** Verified claims of a valid, unexpired, not blacklisted admin JWT. */
    public Optional<Claims> verify(String token, Instant now) {
        Optional<String> configured = password();
        if (token == null || token.length() > 1000 || configured.isEmpty()) {
            return Optional.empty();
        }
        String[] parts = token.split("\\.", -1);
        if (parts.length != 3) {
            return Optional.empty();
        }
        try {
            // Only HS256 is accepted ("alg":"none" or a key confusion attempt fails here).
            JsonNode header = json.readTree(B64_DECODE.decode(parts[0]));
            if (!"HS256".equals(header.path("alg").asText()) || !"JWT".equals(header.path("typ").asText("JWT"))) {
                return Optional.empty();
            }
            byte[] expected = sign(parts[0] + "." + parts[1], configured.get());
            if (!MessageDigest.isEqual(expected, B64_DECODE.decode(parts[2]))) {
                return Optional.empty();
            }
            JsonNode p = json.readTree(B64_DECODE.decode(parts[1]));
            if (!"admin".equals(p.path("sub").asText()) || !"ADMIN".equals(p.path("role").asText())
                || !p.path("exp").canConvertToLong() || !p.path("iat").canConvertToLong()) {
                return Optional.empty();
            }
            Claims claims = new Claims(p.path("jti").asText(), p.path("sid").asText(),
                Instant.ofEpochSecond(p.path("iat").asLong()), Instant.ofEpochSecond(p.path("exp").asLong()));
            if (claims.jti().isEmpty() || claims.sid().isEmpty() || !now.isBefore(claims.expiresAt())
                || revoked.containsKey("jti:" + claims.jti()) || revoked.containsKey("sid:" + claims.sid())) {
                return Optional.empty();
            }
            return Optional.of(claims);
        } catch (IllegalArgumentException | java.io.IOException e) {
            return Optional.empty();
        }
    }

    public boolean isValid(String token, Instant now) {
        return verify(token, now).isPresent();
    }

    /** Blacklists the token and its whole login session until they would expire anyway. */
    public void logout(String token, Instant now) {
        verify(token, now).ifPresent(c -> {
            revoked.put("jti:" + c.jti(), c.expiresAt());
            // A token refreshed later in this session could live up to TOKEN_TTL from now.
            revoked.put("sid:" + c.sid(), now.plus(TOKEN_TTL));
        });
        revoked.values().removeIf(e -> !now.isBefore(e));
    }

    /** Test support: forget all failed attempts and lockouts. */
    public void clearRateLimits() {
        synchronized (attempts) {
            attempts.clear();
        }
    }

    // ---- helpers ------------------------------------------------------------------------------

    private AdminTokenDto issue(String sid, Instant now) {
        Instant expires = now.plus(TOKEN_TTL);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("sub", "admin");
        payload.put("role", "ADMIN");
        payload.put("iat", now.getEpochSecond());
        payload.put("exp", expires.getEpochSecond());
        payload.put("jti", UUID.randomUUID().toString());
        payload.put("sid", sid);
        try {
            String signingInput = B64.encodeToString(HEADER_JSON.getBytes(StandardCharsets.UTF_8)) + "."
                + B64.encodeToString(json.writeValueAsBytes(payload));
            String token = signingInput + "." + B64.encodeToString(sign(signingInput, configuredPassword()));
            return new AdminTokenDto(token, Timestamps.format(expires));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private String configuredPassword() {
        return password().orElseThrow(() -> new ApiException(503, "ADMIN_NOT_CONFIGURED",
            "Der Admin-Zugang ist noch nicht eingerichtet (ADMIN_PASSWORD fehlt)."));
    }

    private Optional<String> password() {
        return config.adminPassword().map(String::strip).filter(p -> !p.isEmpty());
    }

    /** Constant time, also with respect to the length (both sides are hashed first). */
    private static boolean matches(String given, String expected) {
        return MessageDigest.isEqual(sha256(given == null ? "" : given), sha256(expected));
    }

    private static ApiException locked(Instant until, Instant now) {
        long seconds = Math.max(1, Duration.between(now, until).toSeconds());
        long minutes = (seconds + 59) / 60;
        return ApiException.tooManyRequests("Zu viele Fehlversuche. Bitte versuche es in " + minutes
            + (minutes == 1 ? " Minute" : " Minuten") + " erneut.", seconds);
    }

    private void purge(Instant now) {
        attempts.values().removeIf(a -> (a.lockedUntil == null || !now.isBefore(a.lockedUntil))
            && (a.windowStart == null || !now.isBefore(a.windowStart.plus(LOCKOUT))));
    }

    /** HMAC-SHA256 with a secret derived from the admin password and this start's random salt. */
    private byte[] sign(String signingInput, String password) {
        byte[] secret = hmac(startSalt, "maturaball-admin-jwt-v1|" + password);
        return hmac(secret, signingInput);
    }

    private static byte[] hmac(byte[] key, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] sha256(String s) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
