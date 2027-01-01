package org.acme.ball.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * Admin overview of the Vorball (never mixed with the Maturaball's stats). {@code pendingRevenue}: orders
 * awaiting payment (not the unconfirmed ones).
 * {@code cardsToHandOut}: paid cards not picked up yet. {@code unconfirmed}: cards held by orders whose
 * e-mail address is not confirmed yet.
 */
public record VorballStatsDto(BigDecimal paidRevenue, BigDecimal pendingRevenue, int ordersPaid,
                              int ordersAwaitingPayment, int ordersAwaitingEmail, int ordersCancelled,
                              int ordersPickedUp, int cardsPickedUp, int cardsToHandOut, List<Category> categories) {

    public record Category(String type, String name, BigDecimal price, int capacity, int paid, int awaitingPayment,
                           int unconfirmed, int remaining, BigDecimal paidRevenue, BigDecimal pendingRevenue) {
    }
}
