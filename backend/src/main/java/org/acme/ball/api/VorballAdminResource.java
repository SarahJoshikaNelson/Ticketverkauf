package org.acme.ball.api;

import java.time.Instant;
import org.acme.ball.service.VorballInviteService;
import org.acme.ball.dto.PresaleTokenDto;
import org.acme.ball.dto.PresaleInviteResultDto;
import org.acme.ball.dto.PresaleInviteRequest;
import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.QueryParam;
import java.util.List;
import org.acme.ball.dto.VorballOrderDto;
import org.acme.ball.dto.VorballStatsDto;
import org.acme.ball.entity.PaymentMethod;
import org.acme.ball.service.VorballService;

/** Vorball orders for the committee (admins only, like all of {@code /api/admin/*}). */
@RolesAllowed(AdminUsersAugmentor.ROLE)
@Path("/api/admin/vorball")
public class VorballAdminResource {

    private final VorballService vorball;
    private final VorballInviteService invites;

    public VorballAdminResource(VorballService vorball, VorballInviteService invites) {
        this.vorball = vorball;
        this.invites = invites;
    }

    /** Sends a gratis link (1 free Vorball-Ticket) to each address; one result per address. */
    @POST
    @Path("/invite")
    public List<PresaleInviteResultDto> invite(PresaleInviteRequest request) {
        return invites.invite(request == null ? null : request.emails(), request == null ? null : request.text(),
            Instant.now());
    }

    @GET
    @Path("/invites")
    public List<PresaleTokenDto> invites() {
        return invites.all();
    }

    /** {@code ?q=} name, e-mail or reference code; {@code ?status=awaiting_payment|paid|cancelled}. */
    @GET
    @Path("/orders")
    public List<VorballOrderDto> orders(@QueryParam("q") String query, @QueryParam("status") String status) {
        return vorball.orders(query, status);
    }

    @GET
    @Path("/stats")
    public VorballStatsDto stats() {
        return vorball.stats();
    }

    /** {@code ?method=transfer|cash} (default transfer); e-mails "Zahlung erhalten – Karte abholbereit". */
    @POST
    @Path("/orders/{id}/paid")
    public VorballOrderDto markPaid(@PathParam("id") String id, @QueryParam("method") String method) {
        PaymentMethod m = PaymentMethod.parse(method);
        if (!m.paysMoney()) {
            throw org.acme.ball.service.ApiException.badRequest("INVALID_PAYMENT_METHOD",
                "Vorball-Bestellungen werden per Überweisung oder bar bezahlt.");
        }
        return vorball.markPaid(id, m);
    }

    /** {@code ?pickedUp=false} takes a mis-click back; default {@code true}. */
    @POST
    @Path("/orders/{id}/pickup")
    public VorballOrderDto pickup(@PathParam("id") String id, @QueryParam("pickedUp") String pickedUp) {
        return vorball.pickup(id, pickedUp == null || pickedUp.isBlank() || Boolean.parseBoolean(pickedUp));
    }

    @POST
    @Path("/orders/{id}/cancel")
    public VorballOrderDto cancel(@PathParam("id") String id) {
        return vorball.cancel(id);
    }
}
