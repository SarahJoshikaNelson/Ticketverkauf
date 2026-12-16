package org.acme.ball.api;

import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import java.time.Instant;
import org.acme.ball.dto.ClientTokenRequest;
import org.acme.ball.dto.SeatHoldDto;
import org.acme.ball.dto.SeatHoldRequest;
import org.acme.ball.service.SeatService;
import org.jboss.resteasy.reactive.ResponseStatus;

/** Pre-order seat holds ("Weiter" in the seat plan), per browser session. */
@Path("/api/seats")
public class SeatHoldResource {

    private final SeatService seats;

    public SeatHoldResource(SeatService seats) {
        this.seats = seats;
    }

    /** 200 with the held seats per table and the end of the hold; 409 {@code SEAT_TAKEN} with the tables that are too full. */
    @POST
    @Path("/hold")
    public SeatHoldDto hold(SeatHoldRequest request) {
        return seats.hold(request == null ? null : request.tables(), request == null ? null : request.clientToken(),
            Instant.now());
    }

    @POST
    @Path("/release")
    @ResponseStatus(204)
    public void release(ClientTokenRequest request) {
        seats.releaseHolds(request == null ? null : request.clientToken());
    }
}
