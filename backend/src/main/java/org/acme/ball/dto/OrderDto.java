package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.util.List;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.PaymentMethod;
import org.acme.ball.entity.TicketType;

/**
 * {@code amount} includes {@code printFee} (surcharge for printed tickets, 0 without).
 * {@code paidAt}/{@code paymentMethod} are set once an admin recorded the payment.
 * {@code payment} is only present once the e-mail is confirmed (status {@code payment} or {@code paid}),
 * {@code tickets} only once the payment is recorded (status {@code paid}).
 * {@code accessToken}: secret that lets this browser (and e-mail links) open the order again;
 * only ever sent to someone who may see the order anyway.
 * {@code unitPrice}: regular price per ticket; {@code studentTickets} of them at {@code studentUnitPrice}.
 * {@code paymentDueAt}: end of the payment deadline, while the order is unpaid (status {@code email}/{@code payment}).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record OrderDto(String id, String name, String email, BookingMode mode, TicketType type, int qty,
                       List<SeatDto> seats, boolean printed, BigDecimal printFee, BigDecimal amount,
                       OrderStatus status, String created, String paidAt, PaymentMethod paymentMethod,
                       PaymentDto payment, List<TicketDto> tickets, String paymentDueAt,
                       BigDecimal unitPrice, int studentTickets, BigDecimal studentUnitPrice,
                       String accessToken) {
}
