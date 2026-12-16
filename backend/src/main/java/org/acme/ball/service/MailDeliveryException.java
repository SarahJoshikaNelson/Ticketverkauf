package org.acme.ball.service;

/**
 * An e-mail could not be sent. Deliberately not an {@link ApiException}: transactions that roll back
 * only on non-API errors (e.g. {@code OrderService.verify}) must undo their changes, so the step can
 * be retried and the customer never ends up in a state whose e-mail they did not get.
 */
public class MailDeliveryException extends RuntimeException {

    public final int status;
    public final String code;

    public MailDeliveryException(int status, String code, String message, Throwable cause) {
        super(message, cause);
        this.status = status;
        this.code = code;
    }
}
