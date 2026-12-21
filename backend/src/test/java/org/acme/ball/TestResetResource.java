package org.acme.ball;

import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import org.acme.ball.service.DatabaseResetService;
import org.acme.ball.service.GuestAuthService;

/** Test-only endpoint (lives in src/test, so it never ships): resets the shared database. */
@Path("/api/test/reset")
public class TestResetResource {

    private final DatabaseResetService reset;
    private final GuestAuthService guests;

    public TestResetResource(DatabaseResetService reset, GuestAuthService guests) {
        this.reset = reset;
        this.guests = guests;
    }

    /** Also forgets failed guest logins, so a lockout test cannot lock out the next test. */
    @POST
    public void reset() {
        reset.reset();
        guests.clearRateLimits();
    }
}
