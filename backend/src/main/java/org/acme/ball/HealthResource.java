package org.acme.ball;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import java.time.Instant;

/** Minimal endpoint for the hosting check: the frontend calls it to show "Backend läuft". */
@Path("/api/health")
public class HealthResource {

    public record Health(String status, String message, Instant time) {}

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    public Health health() {
        return new Health("ok", "Backend läuft", Instant.now());
    }
}
