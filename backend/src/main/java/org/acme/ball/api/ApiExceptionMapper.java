package org.acme.ball.api;

import jakarta.ws.rs.core.Response;
import org.acme.ball.dto.ErrorDto;
import org.acme.ball.service.ApiException;
import org.acme.ball.service.MailDeliveryException;
import org.jboss.resteasy.reactive.server.ServerExceptionMapper;

public class ApiExceptionMapper {

    @ServerExceptionMapper
    public Response map(ApiException e) {
        return Response.status(e.status).entity(new ErrorDto(e.code, e.getMessage(), e.seats)).build();
    }

    @ServerExceptionMapper
    public Response map(MailDeliveryException e) {
        return Response.status(e.status).entity(new ErrorDto(e.code, e.getMessage(), null)).build();
    }
}
