package org.acme.ball.api;

import jakarta.inject.Inject;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import org.acme.ball.BallService;
import org.acme.ball.dto.LoginRequest;
import org.acme.ball.dto.MailDto;
import org.acme.ball.dto.UserDto;
import org.jboss.resteasy.reactive.ResponseStatus;

/** Demo student login: only checks the school e-mail domain. Not real authentication. */
@Path("/api/login-requests")
public class LoginResource {

    @Inject
    BallService ball;

    @POST
    @ResponseStatus(201)
    public MailDto request(LoginRequest request) {
        return ball.requestLogin(request);
    }

    @POST
    @Path("/{id}/confirm")
    public UserDto confirm(@PathParam("id") String id) {
        return ball.confirmLogin(id);
    }
}
