package org.acme.ball.dto;

import java.math.BigDecimal;
import java.util.List;
import org.acme.ball.entity.TicketType;

/**
 * Finance overview for the admin dashboard, computed on the server from the stored order amounts
 * (never from client prices). Cancelled orders count nowhere.
 * <ul>
 *   <li>{@code paidRevenue}: status {@code paid} (payment recorded).</li>
 *   <li>{@code pendingRevenue}: status {@code payment} (e-mail confirmed, invoice sent, money outstanding).</li>
 *   <li>{@code expectedRevenue} = paid + pending.</li>
 *   <li>{@code unconfirmedRevenue}: status {@code email} (reservation not confirmed yet); not part of
 *       the expected revenue, since such orders may still lapse.</li>
 * </ul>
 * Per category and for printed cards, paid + pending revenue add up exactly to the totals above.
 * {@code plannedTickets} ({@code ball.tickets.planned-max}): planned admission tickets; the overview
 * warns once more standard tickets than that are held (the hard limit is the category capacity).
 * {@code committee}: orders marked paid as "Komitee" (nothing paid): their tickets count as paid tickets,
 * but at 0 € in every revenue figure.
 */
public record AdminStatsDto(BigDecimal paidRevenue, BigDecimal pendingRevenue, BigDecimal expectedRevenue,
                            BigDecimal unconfirmedRevenue, int ordersPaid, int ordersAwaitingPayment,
                            int ordersUnconfirmed, int ordersCancelled, List<Category> categories,
                            Printed printed, int plannedTickets, Committee committee) {

    /**
     * One ticket category. Ticket counts by order status; {@code free} = capacity minus every
     * non-cancelled ticket. Revenue includes the student price where it applied.
     */
    public record Category(TicketType type, String name, BigDecimal unitPrice, int capacity, int paid,
                           int awaitingPayment, int unconfirmed, int free, BigDecimal paidRevenue,
                           BigDecimal pendingRevenue) {
    }

    /** Committee orders: {@code tickets} standard tickets and {@code seats} seats, all free. */
    public record Committee(int orders, int tickets, int seats) {
    }

    /** Printed ball cards (surcharge per ticket). */
    public record Printed(BigDecimal fee, int tickets, int paidTickets, BigDecimal paidRevenue,
                          BigDecimal pendingRevenue) {
    }
}
