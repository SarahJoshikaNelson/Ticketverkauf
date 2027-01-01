package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.AdminStatsDto;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.PaymentMethod;
import org.acme.ball.entity.TicketCategory;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.entity.TicketType;
import org.acme.ball.repository.TicketCategoryRepository;
import org.acme.ball.repository.TicketOrderRepository;

/** Money and ticket totals for the admin overview, from the amounts stored with each order. */
@ApplicationScoped
public class AdminStatsService {

    private final TicketOrderRepository orders;
    private final TicketCategoryRepository categories;
    private final PricingService pricing;
    private final BallConfig config;

    public AdminStatsService(TicketOrderRepository orders, TicketCategoryRepository categories,
                             PricingService pricing, BallConfig config) {
        this.orders = orders;
        this.categories = categories;
        this.pricing = pricing;
        this.config = config;
    }

    @Transactional
    public AdminStatsDto stats() {
        List<TicketOrder> all = orders.listAll();
        BigDecimal paid = sum(all, OrderStatus.PAID);
        BigDecimal pending = sum(all, OrderStatus.PAYMENT);
        return new AdminStatsDto(paid, pending, paid.add(pending), sum(all, OrderStatus.EMAIL),
            count(all, OrderStatus.PAID), count(all, OrderStatus.PAYMENT), count(all, OrderStatus.EMAIL),
            count(all, OrderStatus.CANCELLED),
            List.of(category(all, TicketType.STANDING), category(all, TicketType.SEATED)),
            printed(all), config.tickets().plannedMax(), committee(all));
    }

    /** Committee orders: marked paid without any money; their tickets count as sold, at 0 €. */
    private static AdminStatsDto.Committee committee(List<TicketOrder> all) {
        int orders = 0, tickets = 0, seats = 0;
        for (TicketOrder o : all) {
            if (isCommittee(o)) {
                orders++;
                tickets += o.standingQty;
                seats += o.seatedQty;
            }
        }
        return new AdminStatsDto.Committee(orders, tickets, seats);
    }

    private static boolean isCommittee(TicketOrder o) {
        return o.status == OrderStatus.PAID && o.paymentMethod == PaymentMethod.COMMITTEE;
    }

    private AdminStatsDto.Category category(List<TicketOrder> all, TicketType type) {
        TicketCategory c = categories.findByType(type)
            .orElseThrow(() -> new IllegalStateException("Missing ticket category " + type));
        int paid = tickets(all, type, OrderStatus.PAID);
        int payment = tickets(all, type, OrderStatus.PAYMENT);
        int email = tickets(all, type, OrderStatus.EMAIL);
        return new AdminStatsDto.Category(type, c.name, eur(type == TicketType.STANDING ? pricing.standard() : pricing.lowestSeat()), c.quota, paid, payment, email,
            Math.max(0, c.quota - paid - payment - email),
            eur(revenue(all, type, OrderStatus.PAID)), eur(revenue(all, type, OrderStatus.PAYMENT)));
    }

    private AdminStatsDto.Printed printed(List<TicketOrder> all) {
        int tickets = 0;
        int paidTickets = 0;
        BigDecimal paid = BigDecimal.ZERO;
        BigDecimal pending = BigDecimal.ZERO;
        for (TicketOrder o : all) {
            if (!o.printed || o.status == OrderStatus.CANCELLED) {
                continue;
            }
            tickets += o.cards();
            if (o.status == OrderStatus.PAID) {
                paidTickets += o.cards();
                if (!isCommittee(o)) {
                    paid = paid.add(o.printFee);
                }
            } else if (o.status == OrderStatus.PAYMENT) {
                pending = pending.add(o.printFee);
            }
        }
        return new AdminStatsDto.Printed(eur(config.printedTicketFee()), tickets, paidTickets, eur(paid), eur(pending));
    }

    private static BigDecimal sum(List<TicketOrder> all, OrderStatus status) {
        return eur(all.stream().filter(o -> o.status == status && !isCommittee(o)).map(o -> o.amount)
            .reduce(BigDecimal.ZERO, BigDecimal::add));
    }

    private static int count(List<TicketOrder> all, OrderStatus status) {
        return (int) all.stream().filter(o -> o.status == status).count();
    }

    private static int tickets(List<TicketOrder> all, TicketType type, OrderStatus status) {
        return all.stream().filter(o -> o.status == status)
            .mapToInt(o -> type == TicketType.STANDING ? o.standingQty : o.seatedQty).sum();
    }

    /** Ticket revenue of one kind (student price included), without the printed-card surcharge. */
    private static BigDecimal revenue(List<TicketOrder> all, TicketType type, OrderStatus status) {
        BigDecimal total = BigDecimal.ZERO;
        for (TicketOrder o : all) {
            if (o.status != status || isCommittee(o)) {
                continue;
            }
            if (type == TicketType.SEATED) {
                total = total.add(o.seatedAmountOrZero());
            } else {
                total = total.add(times(o.standingUnitPrice, o.standingQty - o.studentTickets))
                    .add(times(o.studentUnitPrice, o.studentTickets));
            }
        }
        return total;
    }

    /** Euros with cents ({@code 0.00}, not {@code 0}); amounts are stored with 2 decimals anyway. */
    private static BigDecimal eur(BigDecimal value) {
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal times(BigDecimal price, int n) {
        return price == null || n <= 0 ? BigDecimal.ZERO : price.multiply(BigDecimal.valueOf(n));
    }
}
