package org.acme.ball.api;

import jakarta.ws.rs.QueryParam;
import org.acme.ball.service.VorballInviteService;
import org.acme.ball.dto.PresaleValidationDto;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import org.acme.ball.dto.CreateVorballOrderRequest;
import org.acme.ball.dto.VorballAvailabilityDto;
import org.acme.ball.dto.VorballOrderDto;
import org.acme.ball.service.VorballService;
import org.jboss.resteasy.reactive.ResponseStatus;

/** Vorball am Empire (separate from the Maturaball shop): availability and orders, no login needed. */
@Path("/api/vorball")
public class VorballResource {

    private final VorballService vorball;
    private final VorballInviteService invites;

    public VorballResource(VorballService vorball, VorballInviteService invites) {
        this.vorball = vorball;
        this.invites = invites;
    }

    /** Checks a Maturanten gratis link without using it up: {@code {valid, email, used}}. */
    @GET
    @Path("/gratis/validate")
    public PresaleValidationDto validateGratis(@QueryParam("token") String token) {
        return invites.validate(token);
    }

    @GET
    @Path("/availability")
    public VorballAvailabilityDto availability() {
        return vorball.availability();
    }

    /** 201 with the order and its payment details; 409 {@code VORBALL_SOLD_OUT} when a category is too low. */
    @POST
    @Path("/orders")
    @ResponseStatus(201)
    public VorballOrderDto create(CreateVorballOrderRequest request,
                                  @HeaderParam("Idempotency-Key") String idempotencyKey) {
        return vorball.create(request, idempotencyKey);
    }
}
