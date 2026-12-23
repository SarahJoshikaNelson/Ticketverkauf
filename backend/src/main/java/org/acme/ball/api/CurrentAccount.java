package org.acme.ball.api;

import io.quarkus.security.identity.CurrentIdentityAssociation;
import io.quarkus.security.identity.SecurityIdentity;
import jakarta.enterprise.context.RequestScoped;
import io.vertx.ext.web.RoutingContext;
import java.time.Instant;
import java.util.Optional;
import org.acme.ball.service.GuestRef;
import org.acme.ball.service.GuestAuthService;
import org.acme.ball.service.HtlAccount;
import org.eclipse.microprofile.jwt.JsonWebToken;

/**
 * The caller's verified Keycloak account, if any. Authentication is lazy
 * ({@code quarkus.http.auth.proactive=false}): the shop is public, so a missing, expired or invalid
 * token simply means "guest" here instead of a 401. Only {@code /api/admin/*} and
 * {@code /api/scanner/*} require a valid token (HTTP permissions in application.properties).
 */
@RequestScoped
public class CurrentAccount {

    private final CurrentIdentityAssociation association;
    private final RoutingContext request;
    private final GuestAuthService guests;
    private SecurityIdentity identity;
    private boolean resolved;
    private Optional<GuestRef> guest;

    public CurrentAccount(CurrentIdentityAssociation association, RoutingContext request, GuestAuthService guests) {
        this.association = association;
        this.request = request;
        this.guests = guests;
    }

    /** The guest account of a valid {@code X-Guest-Session} header, if any (ignored with an HTL login). */
    public Optional<GuestRef> guest() {
        if (guest == null) {
            guest = get().isPresent() ? Optional.empty()
                : guests.resolve(request.request().getHeader(GuestAuthResource.SESSION_HEADER), Instant.now());
        }
        return guest;
    }

    private SecurityIdentity identity() {
        if (!resolved) {
            resolved = true;
            identity = association.getDeferredIdentity()
                .onFailure().recoverWithNull()
                .await().indefinitely();
        }
        return identity;
    }

    public Optional<HtlAccount> get() {
        SecurityIdentity id = identity();
        if (id == null || id.isAnonymous() || !(id.getPrincipal() instanceof JsonWebToken jwt)) {
            return Optional.empty();
        }
        String username = claim(jwt, "preferred_username");
        String subject = claim(jwt, "sub");
        if (subject == null) {
            subject = username == null ? null : "user:" + username;
        }
        if (subject == null) {
            return Optional.empty();
        }
        return Optional.of(new HtlAccount(subject, username, claim(jwt, "email"), claim(jwt, "name")));
    }

    /** E-mail listed in {@code ADMIN_USERS} (see {@link AdminUsersAugmentor}). */
    public boolean isAdmin() {
        return hasRole(AdminUsersAugmentor.ROLE);
    }

    /** E-mail listed in {@code SCANNER_USERS} or {@code ADMIN_USERS} (see {@link AdminUsersAugmentor}). */
    public boolean isScanner() {
        return hasRole(AdminUsersAugmentor.SCANNER_ROLE);
    }

    private boolean hasRole(String role) {
        SecurityIdentity id = identity();
        return id != null && !id.isAnonymous() && id.hasRole(role);
    }

    private static String claim(JsonWebToken jwt, String name) {
        Object value = jwt.getClaim(name);
        String s = value == null ? null : value.toString().replace("\"", "").strip();
        return s == null || s.isEmpty() ? null : s;
    }
}
