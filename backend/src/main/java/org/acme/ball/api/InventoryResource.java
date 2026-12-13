package org.acme.ball.api;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import org.acme.ball.dto.InventoryDto;
import org.acme.ball.service.InventoryService;

@Path("/api/inventory")
public class InventoryResource {

    private final InventoryService inventory;

    public InventoryResource(InventoryService inventory) {
        this.inventory = inventory;
    }

    @GET
    public InventoryDto inventory() {
        return inventory.inventory();
    }
}
