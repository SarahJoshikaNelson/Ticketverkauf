package org.acme.ball.api;

import io.quarkus.security.identity.AuthenticationRequestContext;
import io.quarkus.security.identity.SecurityIdentity;
import io.quarkus.security.identity.SecurityIdentityAugmentor;
import io.quarkus.security.runtime.QuarkusSecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.acme.ball.config.BallConfig;
import org.eclipse.microprofile.jwt.JsonWebToken;

/**
 * The only source of roles: a verified Keycloak token (iss, aud, azp, signature and expiry checked
 * by quarkus-oidc) whose account is listed (case-insensitive) in {@code ADMIN_USERS} gets the roles
 * {@value #ROLE} and {@value #SCANNER_ROLE}, one listed in {@code SCANNER_USERS} only
 * {@value #SCANNER_ROLE}. Anonymous requests never get one; roles inside the token are ignored.
 *
 * <p>Matching: the {@code email} claim, else {@code upn}; only if the token has neither, the
 * {@code preferred_username} (as listed, or as the part before "@" of a listed address, e.g.
 * {@code j.heissinger} for {@code j.heissinger@students.htl-leonding.ac.at}).
 */
@ApplicationScoped
public class AdminUsersAugmentor implements SecurityIdentityAugmentor {

    public static final String ROLE = "ball-admin";
    public static final String SCANNER_ROLE = "ball-scanner";

    private final AccountList admins;
    private final AccountList scanners;

    public AdminUsersAugmentor(BallConfig config) {
        this.admins = new AccountList(config.keycloak().adminUsers());
        this.scanners = new AccountList(config.keycloak().scannerUsers());
    }

    @Override
    public Uni<SecurityIdentity> augment(SecurityIdentity identity, AuthenticationRequestContext context) {
        boolean admin = admins.matches(identity);
        if (!admin && !scanners.matches(identity)) {
            return Uni.createFrom().item(identity);
        }
        QuarkusSecurityIdentity.Builder builder = QuarkusSecurityIdentity.builder(identity).addRole(SCANNER_ROLE);
        if (admin) {
            builder.addRole(ROLE);
        }
        return Uni.createFrom().item(builder.build());
    }

    /** The accounts of one configured e-mail list. */
    private static final class AccountList {

        private final Set<String> emails;
        private final Set<String> localParts;

        AccountList(Optional<List<String>> configured) {
            this.emails = configured.orElse(List.of()).stream()
                .map(AccountList::normalize).filter(s -> !s.isEmpty()).collect(Collectors.toSet());
            this.localParts = emails.stream().filter(a -> a.contains("@"))
                .map(a -> a.substring(0, a.indexOf('@'))).collect(Collectors.toSet());
        }

        boolean matches(SecurityIdentity identity) {
            if (emails.isEmpty() || identity == null || identity.isAnonymous()
                || !(identity.getPrincipal() instanceof JsonWebToken jwt)) {
                return false;
            }
            String email = claim(jwt, "email");
            if (email == null) {
                email = claim(jwt, "upn");
            }
            if (email != null) {
                return emails.contains(email);
            }
            String username = claim(jwt, "preferred_username");
            return username != null && (emails.contains(username) || localParts.contains(username));
        }

        private static String claim(JsonWebToken jwt, String name) {
            Object value = jwt.getClaim(name);
            String s = value == null ? "" : normalize(value.toString());
            return s.isEmpty() ? null : s;
        }

        private static String normalize(String value) {
            return value.replace("\"", "").strip().toLowerCase(Locale.ROOT);
        }
    }
}
