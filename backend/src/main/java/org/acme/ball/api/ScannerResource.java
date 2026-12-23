package org.acme.ball.api;

import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import java.time.Instant;
import org.acme.ball.dto.CheckInDto;
import org.acme.ball.dto.CheckInRequest;
import org.acme.ball.service.TicketService;

/**
 * Entrance check-in for door staff ({@code SCANNER_USERS} and admins); additionally guarded for all of
 * {@code /api/scanner/*} in application.properties.
 */
@RolesAllowed(AdminUsersAugmentor.SCANNER_ROLE)
@Path("/api/scanner")
public class ScannerResource {

    private final TicketService tickets;

    public ScannerResource(TicketService tickets) {
        this.tickets = tickets;
    }

    /** 200 for every scan result, so the scanner only sees errors for real failures. */
    @POST
    @Path("/check-in")
    public CheckInDto checkIn(CheckInRequest body) {
        return tickets.checkIn(body == null ? null : body.token(), Instant.now());
    }
}
