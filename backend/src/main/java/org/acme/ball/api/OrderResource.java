package org.acme.ball.api;

import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.QueryParam;
import java.util.List;
import org.acme.ball.BallService;
import org.acme.ball.dto.CreateOrderRequest;
import org.acme.ball.dto.OrderDto;
import org.jboss.resteasy.reactive.ResponseStatus;

@Path("/api/orders")
public class OrderResource {

    @Inject
    BallService ball;

    /** Retrying with the same {@code Idempotency-Key} returns the original order instead of booking twice. */
    @POST
    @ResponseStatus(201)
    public OrderDto create(CreateOrderRequest request, @HeaderParam("Idempotency-Key") String idempotencyKey) {
        return ball.createOrder(request, idempotencyKey);
    }

    /** The given orders (sample bookings excluded), e.g. those created in the caller's browser. */
    @GET
    public List<OrderDto> list(@QueryParam("id") List<String> ids) {
        return ball.publicOrders(ids);
    }

    @GET
    @Path("/{id}")
    public OrderDto get(@PathParam("id") String id) {
        return ball.publicOrder(id);
    }

    @POST
    @Path("/{id}/verify")
    public OrderDto verify(@PathParam("id") String id) {
        return ball.verify(id);
    }
}
