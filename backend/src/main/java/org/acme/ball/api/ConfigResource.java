package org.acme.ball.api;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import java.time.Instant;
import org.acme.ball.dto.ConfigDto;
import org.acme.ball.service.PresaleService;

/** Public settings: presale window and status, support contact, payment deadline. */
@Path("/api/config")
public class ConfigResource {

    private final PresaleService presale;

    public ConfigResource(PresaleService presale) {
        this.presale = presale;
    }

    @GET
    public ConfigDto config() {
        return presale.config(Instant.now());
    }
}
