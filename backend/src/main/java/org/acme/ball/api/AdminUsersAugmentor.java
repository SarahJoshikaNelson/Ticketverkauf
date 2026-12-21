package org.acme.ball.api;

import io.quarkus.security.identity.AuthenticationRequestContext;
import io.quarkus.security.identity.SecurityIdentity;
import io.quarkus.security.identity.SecurityIdentityAugmentor;
import io.quarkus.security.runtime.QuarkusSecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import org.acme.ball.config.BallConfig;
import org.eclipse.microprofile.jwt.JsonWebToken;

/**
 * The only source of admin rights: a verified Keycloak token (iss, aud, azp, signature and expiry
 * checked by quarkus-oidc) whose account is listed in {@code ADMIN_USERS} (case-insensitive) gets
 * the role {@value #ROLE}. Anonymous requests never get it; roles inside the token are ignored.
 *
 * <p>Matching: the {@code email} claim, else {@code upn}; only if the token has neither, the
 * {@code preferred_username} (as listed, or as the part before "@" of a listed address, e.g.
 * {@code j.heissinger} for {@code j.heissinger@students.htl-leonding.ac.at}).
 */
@ApplicationScoped
public class AdminUsersAugmentor implements SecurityIdentityAugmentor {

    public static final String ROLE = "ball-admin";

    private final Set<String> admins;
    private final Set<String> adminLocalParts;

    public AdminUsersAugmentor(BallConfig config) {
        this.admins = config.keycloak().adminUsers().orElse(List.of()).stream()
            .map(AdminUsersAugmentor::normalize).filter(s -> !s.isEmpty()).collect(Collectors.toSet());
        this.adminLocalParts = admins.stream().filter(a -> a.contains("@"))
            .map(a -> a.substring(0, a.indexOf('@'))).collect(Collectors.toSet());
    }

    @Override
    public Uni<SecurityIdentity> augment(SecurityIdentity identity, AuthenticationRequestContext context) {
        if (isListed(identity)) {
            return Uni.createFrom().item(QuarkusSecurityIdentity.builder(identity).addRole(ROLE).build());
        }
        return Uni.createFrom().item(identity);
    }

    boolean isListed(SecurityIdentity identity) {
        if (admins.isEmpty() || identity == null || identity.isAnonymous()
            || !(identity.getPrincipal() instanceof JsonWebToken jwt)) {
            return false;
        }
        String email = claim(jwt, "email");
        if (email == null) {
            email = claim(jwt, "upn");
        }
        if (email != null) {
            return admins.contains(email);
        }
        String username = claim(jwt, "preferred_username");
        return username != null && (admins.contains(username) || adminLocalParts.contains(username));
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
