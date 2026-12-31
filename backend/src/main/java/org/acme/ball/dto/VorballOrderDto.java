package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import org.acme.ball.entity.PaymentMethod;
import org.acme.ball.entity.VorballOrderStatus;

/**
 * A Vorball order. {@code id} is the reference code ({@code VORBALL-2026-…}); {@code payment} carries the
 * transfer details while the order is not cancelled; {@code paymentDueAt} only while unpaid.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record VorballOrderDto(String id, String firstName, String lastName, String email, int quantityEvent,
                              int quantitySeason, BigDecimal unitPriceEvent, BigDecimal unitPriceSeason,
                              BigDecimal totalAmount, VorballOrderStatus status, boolean pickedUp, String createdAt,
                              String paidAt, PaymentMethod paymentMethod, String pickedUpAt, String paymentDueAt,
                              PaymentDto payment) {
}
