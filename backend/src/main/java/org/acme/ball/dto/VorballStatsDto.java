package org.acme.ball.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * Admin overview of the Vorball (never mixed with the Maturaball's stats). {@code pendingRevenue}: orders
 * awaiting payment. {@code cardsToHandOut}: paid cards not picked up yet. {@code freeCards}: free cards from
 * Maturanten gratis links (counted as paid cards at 0 €).
 */
public record VorballStatsDto(BigDecimal paidRevenue, BigDecimal pendingRevenue, int ordersPaid,
                              int ordersAwaitingPayment, int ordersCancelled, int ordersPickedUp, int cardsPickedUp,
                              int cardsToHandOut, List<Category> categories, int freeCards) {

    public record Category(String type, String name, BigDecimal price, int capacity, int paid, int awaitingPayment,
                           int remaining, BigDecimal paidRevenue, BigDecimal pendingRevenue) {
    }
}
