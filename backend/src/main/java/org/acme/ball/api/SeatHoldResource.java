package org.acme.ball.api;

import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import java.time.Instant;
import org.acme.ball.dto.ClientTokenRequest;
import org.acme.ball.dto.SeatHoldDto;
import org.acme.ball.dto.SeatHoldRequest;
import org.acme.ball.service.PresaleService;
import org.acme.ball.service.SaleModeService;
import org.acme.ball.service.SeatService;
import org.jboss.resteasy.reactive.ResponseStatus;

/** Pre-order seat holds ("Weiter" in the seat plan), per browser session. */
@Path("/api/seats")
public class SeatHoldResource {

    private final SeatService seats;
    private final PresaleService presale;
    private final SaleModeService saleMode;

    public SeatHoldResource(SeatService seats, PresaleService presale, SaleModeService saleMode) {
        this.seats = seats;
        this.presale = presale;
        this.saleMode = saleMode;
    }

    /** 200 with the held seats per table and the end of the hold; 409 {@code SEAT_TAKEN} with the tables that are too full. */
    @POST
    @Path("/hold")
    public SeatHoldDto hold(SeatHoldRequest request) {
        Instant now = Instant.now();
        presale.requireOpen(now);
        saleMode.requireCanBuy(request == null ? null : request.presaleToken());
        return seats.hold(request == null ? null : request.tables(), request == null ? null : request.clientToken(),
            now);
    }

    @POST
    @Path("/release")
    @ResponseStatus(204)
    public void release(ClientTokenRequest request) {
        seats.releaseHolds(request == null ? null : request.clientToken());
    }
}
