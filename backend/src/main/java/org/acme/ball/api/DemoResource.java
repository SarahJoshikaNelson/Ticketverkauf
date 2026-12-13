package org.acme.ball.api;

import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import org.acme.ball.service.DemoDataService;

@Path("/api/demo")
public class DemoResource {

    private final DemoDataService demo;

    public DemoResource(DemoDataService demo) {
        this.demo = demo;
    }

    /** Restores the sample bookings and clears all demo bookings and mails (for every client). */
    @POST
    @Path("/reset")
    public void reset() {
        demo.reset();
    }
}
