package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.util.List;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.PaymentMethod;

/**
 * {@code amount} includes {@code printFee} (surcharge for printed tickets, 0 without).
 * {@code paidAt}/{@code paymentMethod} are set once an admin recorded the payment.
 * {@code payment} is only present once the e-mail is confirmed (status {@code payment} or {@code paid}),
 * {@code tickets} only once the payment is recorded (status {@code paid}).
 * {@code accessToken}: secret that lets this browser (and e-mail links) open the order again;
 * only ever sent to someone who may see the order anyway.
 * {@code qty} = {@code standingQty} (standard tickets) + {@code seatedQty} (one per seat): an order may
 * contain both, but seats only together with at least one standard ticket (a seat is a surcharge on top
 * of admission). {@code standingUnitPrice}: price per standard ticket (absent without); {@code studentTickets}
 * of them cost {@code studentUnitPrice} instead. {@code seatedAmount}: all seat surcharges (absent without
 * seats), {@code seatLines} per hall. {@code cards}: tickets issued when paid (one per standard ticket with
 * the seats attached, plus a seat card for each seat beyond the standard tickets).
 * {@code paymentDueAt}: end of the payment deadline, while the order is unpaid (status {@code email}/{@code payment}).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record OrderDto(String id, String name, String email, BookingMode mode, int qty, int standingQty,
                       int seatedQty, List<SeatDto> seats, boolean printed, BigDecimal printFee, BigDecimal amount,
                       OrderStatus status, String created, String paidAt, PaymentMethod paymentMethod,
                       PaymentDto payment, List<TicketDto> tickets, String paymentDueAt,
                       BigDecimal standingUnitPrice, BigDecimal seatedAmount, List<SeatLineDto> seatLines,
                       int cards, int studentTickets, BigDecimal studentUnitPrice,
                       String accessToken) {
}
