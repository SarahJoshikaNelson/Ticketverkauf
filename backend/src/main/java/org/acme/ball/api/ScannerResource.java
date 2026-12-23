package org.acme.ball.api;

import io.quarkus.logging.Log;
import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import java.time.Instant;
import org.acme.ball.dto.CheckInDto;
import org.acme.ball.dto.CheckInRequest;
import org.acme.ball.service.HtlAccount;
import org.acme.ball.service.TicketService;

/**
 * Entrance check-in for door staff ({@code SCANNER_USERS} and admins); additionally guarded for all of
 * {@code /api/scanner/*} in application.properties.
 */
@RolesAllowed(AdminUsersAugmentor.SCANNER_ROLE)
@Path("/api/scanner")
public class ScannerResource {

    private final TicketService tickets;
    private final CurrentAccount account;

    public ScannerResource(TicketService tickets, CurrentAccount account) {
        this.tickets = tickets;
        this.account = account;
    }

    /**
     * 200 for every scan result, so the scanner only sees errors for real failures. The log says who
     * scanned (Keycloak {@code sub}), but never the QR token: it is the ticket.
     */
    @POST
    @Path("/check-in")
    public CheckInDto checkIn(CheckInRequest body) {
        CheckInDto checkIn = tickets.checkIn(body == null ? null : body.token(), Instant.now());
        Log.infof("Einlass-Scan: Ticket %s, Ergebnis %s, Konto %s", checkIn.ticketNumber(), checkIn.result(),
            account.get().map(HtlAccount::subject).orElse(null));
        return checkIn;
    }
}
