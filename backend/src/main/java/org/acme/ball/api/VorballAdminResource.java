package org.acme.ball.api;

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
import org.acme.ball.service.ApiException;
import org.acme.ball.service.VorballService;

/** Vorball orders for the committee (admins only, like all of {@code /api/admin/*}). */
@RolesAllowed(AdminUsersAugmentor.ROLE)
@Path("/api/admin/vorball")
public class VorballAdminResource {

    private final VorballService vorball;
    public VorballAdminResource(VorballService vorball) {
        this.vorball = vorball;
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

    /**
     * The transfer came in (the Vorball is paid by bank transfer only; {@code ?method=} may be omitted or
     * {@code transfer}); e-mails "Zahlung erhalten – Karte abholbereit".
     */
    @POST
    @Path("/orders/{id}/paid")
    public VorballOrderDto markPaid(@PathParam("id") String id, @QueryParam("method") String method) {
        if (method != null && !method.isBlank() && !method.strip().equalsIgnoreCase("transfer")) {
            throw ApiException.badRequest("INVALID_PAYMENT_METHOD",
                "Vorball-Karten werden nur per Überweisung bezahlt.");
        }
        return vorball.markPaid(id, PaymentMethod.TRANSFER);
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
