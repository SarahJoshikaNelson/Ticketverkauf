package org.acme.ball.api;

import jakarta.inject.Inject;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import org.acme.ball.BallService;

@Path("/api/demo")
public class DemoResource {

    @Inject
    BallService ball;

    /** Restores the sample bookings and clears all demo bookings and mails (for every client). */
    @POST
    @Path("/reset")
    public void reset() {
        ball.reset();
    }
}
