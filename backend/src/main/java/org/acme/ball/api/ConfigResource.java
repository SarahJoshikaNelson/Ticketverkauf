package org.acme.ball.api;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import java.time.Instant;
import org.acme.ball.dto.ConfigDto;
import org.acme.ball.service.PresaleService;
import org.acme.ball.service.SaleModeService;

/** Public settings: presale window and status, sale mode, support contact, payment deadline. */
@Path("/api/config")
public class ConfigResource {

    private final PresaleService presale;
    private final SaleModeService saleMode;

    public ConfigResource(PresaleService presale, SaleModeService saleMode) {
        this.presale = presale;
        this.saleMode = saleMode;
    }

    @GET
    public ConfigDto config() {
        return presale.config(Instant.now(), saleMode.current());
    }
}
