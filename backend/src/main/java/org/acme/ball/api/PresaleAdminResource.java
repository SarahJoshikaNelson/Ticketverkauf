package org.acme.ball.api;

import jakarta.annotation.security.RolesAllowed;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import java.time.Instant;
import java.util.List;
import org.acme.ball.dto.PresaleInviteRequest;
import org.acme.ball.dto.PresaleInviteResultDto;
import org.acme.ball.dto.PresaleTokenDto;
import org.acme.ball.dto.SaleModeDto;
import org.acme.ball.entity.SaleMode;
import org.acme.ball.service.PresaleInviteService;
import org.acme.ball.service.SaleModeService;

/** Maturanten presale: sale mode and one-time invite links (admins only, like all of {@code /api/admin/*}). */
@RolesAllowed(AdminUsersAugmentor.ROLE)
@Path("/api/admin/presale")
public class PresaleAdminResource {

    private final SaleModeService saleMode;
    private final PresaleInviteService invites;

    public PresaleAdminResource(SaleModeService saleMode, PresaleInviteService invites) {
        this.saleMode = saleMode;
        this.invites = invites;
    }

    @GET
    @Path("/mode")
    public SaleModeDto mode() {
        return new SaleModeDto(saleMode.current().name());
    }

    @PUT
    @Path("/mode")
    public SaleModeDto setMode(SaleModeDto request) {
        return new SaleModeDto(saleMode.set(request == null ? null : SaleMode.parse(request.mode()), Instant.now()).name());
    }

    /** Creates a token per address and e-mails its link; one result per address. */
    @POST
    @Path("/invite")
    public List<PresaleInviteResultDto> invite(PresaleInviteRequest request) {
        return invites.invite(request == null ? null : request.emails(), request == null ? null : request.text(),
            Instant.now());
    }

    @GET
    @Path("/tokens")
    public List<PresaleTokenDto> tokens() {
        return invites.all();
    }
}
