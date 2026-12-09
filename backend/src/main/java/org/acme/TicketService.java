package org.acme;

import jakarta.enterprise.context.ApplicationScoped;
import java.util.concurrent.atomic.AtomicInteger;

@ApplicationScoped
public class TicketService {

    private final AtomicInteger bookedTickets = new AtomicInteger(0);

    public int getCount() {
        return bookedTickets.get();
    }

    public int book() {
        return bookedTickets.incrementAndGet();
    }
}
