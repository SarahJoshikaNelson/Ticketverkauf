package org.acme.ball.api;

import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import org.acme.ball.dto.LoginRequest;
import org.acme.ball.dto.UserDto;
import org.acme.ball.service.AuthService;
import org.jboss.resteasy.reactive.ResponseStatus;

/** School login: a one-time login link is e-mailed to the school address. */
@Path("/api/login-requests")
public class LoginResource {

    private final AuthService auth;

    public LoginResource(AuthService auth) {
        this.auth = auth;
    }

    @POST
    @ResponseStatus(204)
    public void request(LoginRequest request) {
        auth.requestLogin(request);
    }

    @POST
    @Path("/{id}/confirm")
    public UserDto confirm(@PathParam("id") String id) {
        return auth.confirmLogin(id);
    }
}
