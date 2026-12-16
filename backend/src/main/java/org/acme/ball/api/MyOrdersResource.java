package org.acme.ball.api;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import java.util.List;
import org.acme.ball.dto.OrderDto;
import org.acme.ball.service.ApiException;
import org.acme.ball.service.OrderService;

/**
 * "Meine Tickets": every order placed with the signed-in account, HTL (Keycloak {@code sub}) or
 * a guest's confirmed e-mail address ({@code X-Guest-Session}, all orders of that address). 401 otherwise.
 */
@Path("/api/my-orders")
public class MyOrdersResource {

    private final OrderService orders;
    private final CurrentAccount account;

    public MyOrdersResource(OrderService orders, CurrentAccount account) {
        this.orders = orders;
        this.account = account;
    }

    @GET
    public List<OrderDto> myOrders() {
        var htl = account.get();
        if (htl.isPresent()) {
            return orders.myOrders(htl.get());
        }
        return orders.myOrders(account.guest().orElseThrow(() ->
            ApiException.unauthorized("LOGIN_REQUIRED", "Bitte bestätige deine E-Mail-Adresse, um deine Tickets zu sehen.")));
    }
}
