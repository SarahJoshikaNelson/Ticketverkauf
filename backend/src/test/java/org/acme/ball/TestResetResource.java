package org.acme.ball;

import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import org.acme.ball.service.AdminAuthService;
import org.acme.ball.service.DatabaseResetService;

/** Test-only endpoint (lives in src/test, so it never ships): resets the shared database. */
@Path("/api/test/reset")
public class TestResetResource {

    private final DatabaseResetService reset;
    private final AdminAuthService adminAuth;

    public TestResetResource(DatabaseResetService reset, AdminAuthService adminAuth) {
        this.reset = reset;
        this.adminAuth = adminAuth;
    }

    /** Also forgets failed admin logins, so a lockout test cannot lock out the next test. */
    @POST
    public void reset() {
        reset.reset();
        adminAuth.clearRateLimits();
    }
}
