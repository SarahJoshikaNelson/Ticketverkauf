package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.util.List;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.TicketType;

/** {@code payment} is only present once the e-mail is confirmed (status {@code payment} or {@code paid}). */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record OrderDto(String id, String name, String email, BookingMode mode, TicketType type, int qty,
                       List<SeatDto> seats, BigDecimal amount, OrderStatus status, String created, boolean seed,
                       PaymentDto payment) {
}
