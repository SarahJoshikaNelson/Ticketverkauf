package org.acme.ball.api;

import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Response;
import org.acme.ball.service.PrintedTicketPdfService;

/** Ticket exports for the committee (admins only, like all of {@code /api/admin/*}). */
@RolesAllowed(AdminUsersAugmentor.ROLE)
@Path("/api/admin/tickets")
public class AdminTicketResource {

    private final PrintedTicketPdfService pdf;

    public AdminTicketResource(PrintedTicketPdfService pdf) {
        this.pdf = pdf;
    }

    /**
     * All printed ball cards of non-cancelled orders, one per page ({@code X-Ticket-Count} = pages);
     * 404 {@code NO_PRINTED_TICKETS} while there are none.
     */
    @GET
    @Path("/printed/pdf")
    @Produces("application/pdf")
    public Response printedPdf() {
        PrintedTicketPdfService.Pdf file = pdf.printedTickets();
        return Response.ok(file.bytes(), "application/pdf")
            .header("Content-Disposition", "attachment; filename=\"gedruckte-tickets.pdf\"")
            .header("X-Ticket-Count", file.pages())
            .build();
    }
}
