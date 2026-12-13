package org.acme.ball.api;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.QueryParam;
import java.util.List;
import org.acme.ball.dto.MailDto;
import org.acme.ball.service.MailSimulationService;

@Path("/api/mail")
public class MailResource {

    private final MailSimulationService mail;

    public MailResource(MailSimulationService mail) {
        this.mail = mail;
    }

    @GET
    public List<MailDto> list(@QueryParam("id") List<String> ids, @QueryParam("orderId") List<String> orderIds) {
        return mail.inbox(ids, orderIds);
    }
}
