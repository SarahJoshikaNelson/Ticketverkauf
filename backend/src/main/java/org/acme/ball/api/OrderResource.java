package org.acme.ball.api;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import java.util.List;
import org.acme.ball.dto.CreateOrderRequest;
import org.acme.ball.dto.OrderDto;
import org.acme.ball.service.OrderService;
import org.jboss.resteasy.reactive.ResponseStatus;

@Path("/api/orders")
public class OrderResource {

    private final OrderService orders;

    public OrderResource(OrderService orders) {
        this.orders = orders;
    }

    /** Retrying with the same {@code Idempotency-Key} returns the original order instead of booking twice. */
    @POST
    @ResponseStatus(201)
    public OrderDto create(CreateOrderRequest request, @HeaderParam("Idempotency-Key") String idempotencyKey) {
        return orders.create(request, idempotencyKey);
    }

    /** The given orders (sample bookings excluded), e.g. those created in the caller's browser. */
    @GET
    public List<OrderDto> list(@QueryParam("id") List<String> ids) {
        return orders.publicOrders(ids);
    }

    @GET
    @Path("/{id}")
    public OrderDto get(@PathParam("id") String id) {
        return orders.publicOrder(id);
    }

    @POST
    @Path("/{id}/verify")
    public OrderDto verify(@PathParam("id") String id) {
        return orders.verify(id);
    }

    /** GiroCode (EPC QR code) for the bank transfer, once the reservation is confirmed. */
    @GET
    @Path("/{id}/payment-qr")
    @Produces("image/png")
    public byte[] paymentQr(@PathParam("id") String id) {
        return orders.paymentQr(id);
    }

    /** QR code of one ticket by its number (only for paid orders), e.g. for the order page. */
    @GET
    @Path("/{id}/tickets/{ticketNumber}/qr")
    @Produces("image/png")
    public byte[] ticketQr(@PathParam("id") String id, @PathParam("ticketNumber") String ticketNumber) {
        return orders.ticketQr(id, ticketNumber);
    }
}
