package org.acme.ball.api;

import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.QueryParam;
import java.util.List;
import org.acme.ball.dto.OrderDto;
import org.acme.ball.entity.PaymentMethod;
import org.acme.ball.service.OrderService;

/**
 * Finance team endpoints. Only for accounts whose Keycloak e-mail is listed in {@code ADMIN_USERS};
 * additionally guarded for all of {@code /api/admin/*} in application.properties.
 */
@RolesAllowed(AdminUsersAugmentor.ROLE)
@Path("/api/admin/orders")
public class AdminResource {

    private final OrderService orders;

    public AdminResource(OrderService orders) {
        this.orders = orders;
    }

    @GET
    public List<OrderDto> orders() {
        return orders.allOrders();
    }

    /** Records the payment ({@code ?method=transfer|cash}, default transfer) and e-mails the tickets. */
    @POST
    @Path("/{id}/payment")
    public OrderDto markPaid(@PathParam("id") String id, @QueryParam("method") String method) {
        return orders.markPaid(id, PaymentMethod.parse(method));
    }

    @POST
    @Path("/{id}/cancel")
    public OrderDto cancel(@PathParam("id") String id) {
        return orders.cancel(id);
    }
}
