package org.acme.ball.api;

import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import org.acme.ball.BallService;
import org.acme.ball.dto.InventoryDto;

@Path("/api/inventory")
public class InventoryResource {

    @Inject
    BallService ball;

    @GET
    public InventoryDto inventory() {
        return ball.inventory();
    }
}
