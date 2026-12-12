package org.acme.ball.api;

import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.QueryParam;
import java.util.List;
import org.acme.ball.BallService;
import org.acme.ball.dto.MailDto;

@Path("/api/mail")
public class MailResource {

    @Inject
    BallService ball;

    @GET
    public List<MailDto> list(@QueryParam("id") List<String> ids, @QueryParam("orderId") List<String> orderIds) {
        return ball.mails(ids, orderIds);
    }
}
