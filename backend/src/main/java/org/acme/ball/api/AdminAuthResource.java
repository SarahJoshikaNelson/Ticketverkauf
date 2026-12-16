package org.acme.ball.api;

import io.vertx.core.http.HttpServerRequest;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.core.Context;
import java.time.Instant;
import org.acme.ball.dto.AdminLoginRequest;
import org.acme.ball.dto.AdminTokenDto;
import org.acme.ball.service.AdminAuthService;
import org.jboss.resteasy.reactive.ResponseStatus;

/** Admin login, token refresh and logout. {@code /login} is the only admin endpoint reachable without a token. */
@Path("/api/admin")
public class AdminAuthResource {

    private final AdminAuthService auth;

    public AdminAuthResource(AdminAuthService auth) {
        this.auth = auth;
    }

    /** 200 with a token; 401 wrong password; 429 after too many failures (with {@code Retry-After}). */
    @POST
    @Path("/login")
    public AdminTokenDto login(AdminLoginRequest request, @Context HttpServerRequest http) {
        String ip = http.remoteAddress() == null ? null : http.remoteAddress().hostAddress();
        return auth.login(request == null ? null : request.password(), ip, Instant.now());
    }

    /** Sliding expiration: swaps the caller's still valid JWT for one with a fresh 30 minutes. */
    @POST
    @Path("/refresh")
    public AdminTokenDto refresh(@HeaderParam("Authorization") String authorization) {
        return auth.refresh(AdminAuthFilter.bearer(authorization), Instant.now());
    }

    /** Invalidates the caller's token (it passed {@link AdminAuthFilter} to get here). */
    @POST
    @Path("/logout")
    @ResponseStatus(204)
    public void logout(@HeaderParam("Authorization") String authorization) {
        auth.logout(AdminAuthFilter.bearer(authorization), Instant.now());
    }
}
