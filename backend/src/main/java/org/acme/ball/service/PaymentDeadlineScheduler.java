package org.acme.ball.service;

import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.Instant;

/** Cancels reservations that were not paid within the payment deadline ({@code ball.payment.deadline-days}). */
@ApplicationScoped
public class PaymentDeadlineScheduler {

    private final OrderService orders;

    public PaymentDeadlineScheduler(OrderService orders) {
        this.orders = orders;
    }

    @Scheduled(every = "10m", delayed = "30s", concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    void cancelOverdueReservations() {
        orders.cancelOverdue(Instant.now());
    }
}
