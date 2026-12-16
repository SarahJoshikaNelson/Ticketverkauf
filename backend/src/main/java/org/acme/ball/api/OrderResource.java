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
import org.acme.ball.dto.OrderRefDto;
import org.acme.ball.service.OrderViewer;
import org.acme.ball.service.OrderService;
import org.jboss.resteasy.reactive.ResponseStatus;

@Path("/api/orders")
public class OrderResource {

    private final OrderService orders;
    private final CurrentAccount account;

    public OrderResource(OrderService orders, CurrentAccount account) {
        this.orders = orders;
        this.account = account;
    }

    private OrderViewer viewer(String token) {
        return new OrderViewer(token, account.get(), account.guest(), account.isAdmin());
    }

    /**
     * Places an order (without login, with a guest account or an HTL account). The answer carries the order's access token,
     * which the browser keeps to show the order again later. Retrying with the same
     * {@code Idempotency-Key} returns the original order instead of booking twice.
     */
    @POST
    @ResponseStatus(201)
    public OrderDto create(CreateOrderRequest request, @HeaderParam("Idempotency-Key") String idempotencyKey) {
        return orders.create(request, idempotencyKey, account.get(), account.guest());
    }



    /** The orders this browser knows (booking number + access token each); others are left out. */
    @POST
    @Path("/by-refs")
    public List<OrderDto> byRefs(List<OrderRefDto> refs) {
        return orders.ordersByRefs(refs);
    }

    /** {@code ?t=} access token (or the owning HTL account / an admin); 404 otherwise. */
    @GET
    @Path("/{id}")
    public OrderDto get(@PathParam("id") String id, @QueryParam("t") String token) {
        return orders.publicOrder(id, viewer(token));
    }

    /** The confirmation link from the first e-mail ({@code #order/<id>?confirm=1&t=<token>}). */
    @POST
    @Path("/{id}/verify")
    public OrderDto verify(@PathParam("id") String id, @QueryParam("t") String token) {
        return orders.verify(id, viewer(token));
    }

    /** GiroCode (EPC QR code) for the bank transfer, once the reservation is confirmed. */
    @GET
    @Path("/{id}/payment-qr")
    @Produces("image/png")
    public byte[] paymentQr(@PathParam("id") String id, @QueryParam("t") String token) {
        return orders.paymentQr(id, viewer(token));
    }

    /** QR code of one ticket by its number (only for paid orders), e.g. for the order page. */
    @GET
    @Path("/{id}/tickets/{ticketNumber}/qr")
    @Produces("image/png")
    public byte[] ticketQr(@PathParam("id") String id, @PathParam("ticketNumber") String ticketNumber,
                           @QueryParam("t") String token) {
        return orders.ticketQr(id, ticketNumber, viewer(token));
    }
}
