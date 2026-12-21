package org.acme.ball.api;

import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import org.acme.ball.dto.AdminStatsDto;
import org.acme.ball.service.AdminStatsService;

/** Finance overview (paid / outstanding / expected revenue, tickets per category). Admins only. */
@RolesAllowed(AdminUsersAugmentor.ROLE)
@Path("/api/admin/stats")
public class AdminStatsResource {

    private final AdminStatsService stats;

    public AdminStatsResource(AdminStatsService stats) {
        this.stats = stats;
    }

    @GET
    public AdminStatsDto stats() {
        return stats.stats();
    }
}
