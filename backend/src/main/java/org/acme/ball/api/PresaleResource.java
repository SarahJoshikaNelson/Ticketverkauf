package org.acme.ball.api;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.QueryParam;
import org.acme.ball.dto.PresaleValidationDto;
import org.acme.ball.service.SaleModeService;

/** Public check of a presale invite link (it is only used up by an order). */
@Path("/api/presale")
public class PresaleResource {

    private final SaleModeService saleMode;

    public PresaleResource(SaleModeService saleMode) {
        this.saleMode = saleMode;
    }

    @GET
    @Path("/validate")
    public PresaleValidationDto validate(@QueryParam("token") String token) {
        return saleMode.validate(token);
    }
}
