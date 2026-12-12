package org.acme.ball.api;

import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import java.util.List;
import org.acme.ball.BallService;
import org.acme.ball.dto.OrderDto;

/** Finance team endpoints. Unprotected, like the prototype's open admin demo. Add auth before go-live. */
@Path("/api/admin/orders")
public class AdminResource {

    @Inject
    BallService ball;

    @GET
    public List<OrderDto> orders() {
        return ball.allOrders();
    }

    @POST
    @Path("/{id}/payment")
    public OrderDto markPaid(@PathParam("id") String id) {
        return ball.markPaid(id);
    }

    @POST
    @Path("/{id}/cancel")
    public OrderDto cancel(@PathParam("id") String id) {
        return ball.cancel(id);
    }
}
