package org.acme.ball.api;

import io.vertx.core.http.HttpServerRequest;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.core.Context;
import java.time.Instant;
import org.acme.ball.dto.GuestCodeRequest;
import org.acme.ball.dto.GuestFromOrderRequest;
import org.acme.ball.dto.GuestLinkRequest;
import org.acme.ball.dto.GuestSessionDto;
import org.acme.ball.dto.GuestTokenRequest;
import org.acme.ball.service.GuestAuthService;
import org.jboss.resteasy.reactive.ResponseStatus;

/**
 * Guests without account: the code (or the link) from the login mail confirms the address, then
 * "Meine Tickets" shows every order of it.
 */
@Path("/api/auth/guest")
public class GuestAuthResource {

    public static final String SESSION_HEADER = "X-Guest-Session";

    private final GuestAuthService guests;

    public GuestAuthResource(GuestAuthService guests) {
        this.guests = guests;
    }

    /** 204: a login mail (6-digit code + link {@code #meine-tickets?login=…}) is on its way; 429 when asked too often. */
    @POST
    @Path("/link")
    @ResponseStatus(204)
    public void requestLink(GuestLinkRequest r, @Context HttpServerRequest http) {
        String ip = http.remoteAddress() == null ? null : http.remoteAddress().hostAddress();
        guests.requestLink(r == null ? null : r.name(), r == null ? null : r.email(), ip, Instant.now());
    }

    /** Code typed in the login dialog: 200 with a session; 401 {@code INVALID_CODE}. */
    @POST
    @Path("/verify")
    public GuestSessionDto fromCode(GuestCodeRequest r) {
        return guests.fromCode(r == null ? null : r.email(), r == null ? null : r.code(), Instant.now());
    }

    /** Login link clicked: 200 with a session for {@code X-Guest-Session}; 401 {@code INVALID_LINK}. */
    @POST
    @Path("/session")
    public GuestSessionDto fromLink(GuestTokenRequest r) {
        return guests.fromLink(r == null ? null : r.token(), Instant.now());
    }

    /** Order confirmation link clicked ({@code &k=}): the same session, no extra mail needed. */
    @POST
    @Path("/from-order")
    public GuestSessionDto fromOrder(GuestFromOrderRequest r) {
        return guests.fromOrder(r == null ? null : r.orderId(), r == null ? null : r.key(), Instant.now());
    }

    @POST
    @Path("/logout")
    @ResponseStatus(204)
    public void logout(@HeaderParam(SESSION_HEADER) String token) {
        guests.logout(token);
    }
}
