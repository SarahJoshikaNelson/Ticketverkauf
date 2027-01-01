package org.acme.ball.api;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.QueryParam;
import org.acme.ball.dto.CreateVorballOrderRequest;
import org.acme.ball.dto.VorballAvailabilityDto;
import org.acme.ball.dto.VorballOrderDto;
import org.acme.ball.service.VorballService;
import org.jboss.resteasy.reactive.ResponseStatus;

/** Vorball am Empire (separate from the Maturaball shop): availability and orders, no login needed. */
@Path("/api/vorball")
public class VorballResource {

    private final VorballService vorball;
    public VorballResource(VorballService vorball) {
        this.vorball = vorball;
    }

    @GET
    @Path("/availability")
    public VorballAvailabilityDto availability() {
        return vorball.availability();
    }

    /**
     * 201 with the order (status {@code awaiting_email}, no payment details yet: they follow after the
     * e-mail confirmation); 409 {@code VORBALL_SOLD_OUT} when a category is too low.
     */
    @POST
    @Path("/orders")
    @ResponseStatus(201)
    public VorballOrderDto create(CreateVorballOrderRequest request,
                                  @HeaderParam("Idempotency-Key") String idempotencyKey) {
        return vorball.create(request, idempotencyKey);
    }

    /** The confirmation link from the first mail: 200 with the order and its payment details. */
    @POST
    @Path("/orders/{ref}/verify")
    public VorballOrderDto verify(@PathParam("ref") String ref, @QueryParam("t") String token) {
        return vorball.verify(ref, token);
    }
}
