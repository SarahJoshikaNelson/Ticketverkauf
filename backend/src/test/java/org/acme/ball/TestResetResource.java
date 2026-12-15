package org.acme.ball;

import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import org.acme.ball.service.DatabaseResetService;

/** Test-only endpoint (lives in src/test, so it never ships): resets the shared database. */
@Path("/api/test/reset")
public class TestResetResource {

    private final DatabaseResetService reset;

    public TestResetResource(DatabaseResetService reset) {
        this.reset = reset;
    }

    @POST
    public void reset() {
        reset.reset();
    }
}
