package org.acme.ball.service;

import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.Instant;
import org.jboss.logging.Logger;

/** Periodically frees seats of reservations whose e-mail was not confirmed in time. */
@ApplicationScoped
public class SeatCleanupScheduler {

    private static final Logger LOG = Logger.getLogger(SeatCleanupScheduler.class);

    private final SeatService seats;

    public SeatCleanupScheduler(SeatService seats) {
        this.seats = seats;
    }

    @Scheduled(every = "${ball.reservation.cleanup-interval:30s}",
        concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    void releaseExpiredReservations() {
        int expired = seats.releaseExpired(Instant.now());
        if (expired > 0) {
            LOG.infof("Released the seats of %d expired reservation(s)", expired);
        }
    }
}
