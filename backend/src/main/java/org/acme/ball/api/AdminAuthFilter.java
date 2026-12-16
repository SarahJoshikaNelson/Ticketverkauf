package org.acme.ball.api;

import jakarta.annotation.Priority;
import jakarta.ws.rs.HttpMethod;
import jakarta.ws.rs.Priorities;
import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.container.ContainerRequestFilter;
import jakarta.ws.rs.container.PreMatching;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.Provider;
import java.time.Instant;
import org.acme.ball.dto.ErrorDto;
import org.acme.ball.service.AdminAuthService;

/**
 * Guards every {@code /api/admin/**} request except {@code /api/admin/login}: without a valid
 * {@code Authorization: Bearer <token>} it is answered with 401 before any resource runs. Pre-matching,
 * so it also covers paths that would not match a resource.
 */
@Provider
@PreMatching
@Priority(Priorities.AUTHENTICATION)
public class AdminAuthFilter implements ContainerRequestFilter {

    private final AdminAuthService auth;

    public AdminAuthFilter(AdminAuthService auth) {
        this.auth = auth;
    }

    @Override
    public void filter(ContainerRequestContext ctx) {
        String path = "/" + ctx.getUriInfo().getPath().replaceAll("^/+", "").replaceAll("/+", "/");
        String lower = path.toLowerCase(java.util.Locale.ROOT);
        boolean admin = lower.equals("/api/admin") || lower.startsWith("/api/admin/");
        if (!admin || ctx.getMethod().equals(HttpMethod.OPTIONS)
            || (lower.equals("/api/admin/login") && ctx.getMethod().equals(HttpMethod.POST))) {
            return;
        }
        if (!auth.isValid(bearer(ctx.getHeaderString(HttpHeaders.AUTHORIZATION)), Instant.now())) {
            ctx.abortWith(Response.status(Response.Status.UNAUTHORIZED)
                .header(HttpHeaders.WWW_AUTHENTICATE, "Bearer")
                .type(MediaType.APPLICATION_JSON_TYPE)
                .entity(new ErrorDto("UNAUTHORIZED", "Bitte melde dich im Admin-Bereich an.", null))
                .build());
        }
    }

    static String bearer(String header) {
        if (header == null || !header.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return null;
        }
        return header.substring(7).strip();
    }
}
