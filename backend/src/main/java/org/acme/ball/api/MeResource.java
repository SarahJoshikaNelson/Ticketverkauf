package org.acme.ball.api;

import jakarta.transaction.Transactional;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import org.acme.ball.dto.MeDto;
import org.acme.ball.repository.TicketOrderRepository;

/** Login state for the frontend: signed in, admin, scanner, student discount still available. Public. */
@Path("/api/me")
public class MeResource {

    private final CurrentAccount account;
    private final TicketOrderRepository orders;

    public MeResource(CurrentAccount account, TicketOrderRepository orders) {
        this.account = account;
        this.orders = orders;
    }

    @GET
    @Transactional
    public MeDto me() {
        var htl = account.get();
        if (htl.isPresent()) {
            var a = htl.get();
            return new MeDto(true, "htl", a.username(), a.name(), a.email(), account.isAdmin(),
                account.isScanner(), !orders.hasActiveStudentDiscount(a.subject()));
        }
        return account.guest()
            .map(g -> new MeDto(true, "guest", null, g.name(), g.email(), false, false, false))
            .orElse(new MeDto(false, null, null, null, null, false, false, false));
    }
}
