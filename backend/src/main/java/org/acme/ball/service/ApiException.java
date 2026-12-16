package org.acme.ball.service;

import java.util.List;
import org.acme.ball.dto.SeatDto;

/** Business error, mapped to an HTTP status and a {@code {code, message}} body by the API layer. */
public class ApiException extends RuntimeException {

    public final int status;
    public final String code;
    public final List<SeatDto> seats;
    /** Seconds for a {@code Retry-After} header (429 responses), else {@code null}. */
    public Long retryAfterSeconds;

    public ApiException(int status, String code, String message) {
        this(status, code, message, null);
    }

    public ApiException(int status, String code, String message, List<SeatDto> seats) {
        super(message);
        this.status = status;
        this.code = code;
        this.seats = seats;
    }

    public static ApiException badRequest(String code, String message) {
        return new ApiException(400, code, message);
    }

    public static ApiException notFound(String message) {
        return new ApiException(404, "NOT_FOUND", message);
    }

    public static ApiException unauthorized(String code, String message) {
        return new ApiException(401, code, message);
    }

    public static ApiException tooManyRequests(String message, long retryAfterSeconds) {
        ApiException e = new ApiException(429, "TOO_MANY_ATTEMPTS", message);
        e.retryAfterSeconds = retryAfterSeconds;
        return e;
    }

    public static ApiException conflict(String code, String message) {
        return new ApiException(409, code, message);
    }
}
