package org.acme;

import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;

@Path("/api/tickets")
@Produces(MediaType.APPLICATION_JSON)
public class TicketResource {

    @Inject
    TicketService ticketService;

    @GET
    public TicketCount getCount() {
        return new TicketCount(ticketService.getCount());
    }

    @POST
    @Path("/book")
    public TicketCount book() {
        return new TicketCount(ticketService.book());
    }
}
