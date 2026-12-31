package org.acme.ball.api;

import io.quarkus.logging.Log;
import jakarta.persistence.LockTimeoutException;
import jakarta.persistence.OptimisticLockException;
import jakarta.persistence.PessimisticLockException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.acme.ball.dto.ErrorDto;
import org.acme.ball.service.ApiException;
import org.acme.ball.service.MailDeliveryException;
import org.jboss.resteasy.reactive.server.ServerExceptionMapper;

public class ApiExceptionMapper {

    @ServerExceptionMapper
    public Response map(ApiException e) {
        // Always JSON, also on endpoints that otherwise answer a PNG or PDF.
        Response.ResponseBuilder response = Response.status(e.status).type(MediaType.APPLICATION_JSON)
            .entity(new ErrorDto(e.code, e.getMessage(), e.tables));
        if (e.retryAfterSeconds != null) {
            response.header("Retry-After", e.retryAfterSeconds);
        }
        return response.build();
    }

    /**
     * A row lock could not be taken in time (very heavy load) or a concurrent change won: nothing
     * was booked, the client may simply try again. Never a 500.
     */
    @ServerExceptionMapper({PessimisticLockException.class, LockTimeoutException.class,
        OptimisticLockException.class, org.hibernate.exception.LockAcquisitionException.class,
        org.hibernate.StaleStateException.class})
    public Response mapLockFailure(RuntimeException e) {
        Log.warnf("Lock conflict, request rejected for retry: %s", e.toString());
        return Response.status(503).header("Retry-After", 1)
            .entity(new ErrorDto("TRY_AGAIN", "Gerade ist sehr viel los. Bitte versuche es gleich noch einmal.", null))
            .build();
    }

    @ServerExceptionMapper
    public Response map(MailDeliveryException e) {
        return Response.status(e.status).entity(new ErrorDto(e.code, e.getMessage(), null)).build();
    }
}
