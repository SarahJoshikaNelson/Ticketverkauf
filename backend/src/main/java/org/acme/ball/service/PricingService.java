package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import java.math.BigDecimal;
import org.acme.ball.config.BallConfig;
import org.acme.ball.entity.TicketType;

/**
 * Ticket prices from {@code ball.prices.*} (PRICE_STANDARD / PRICE_STUDENT / PRICE_SEATED). The
 * server alone computes every amount; prices sent by a client are never used.
 */
@ApplicationScoped
public class PricingService {

    private final BallConfig.Prices prices;

    public PricingService(BallConfig config) {
        this.prices = config.prices();
    }

    /** Regular price per ticket of a category. */
    public BigDecimal regular(TicketType type) {
        return type == TicketType.STANDING ? prices.standard() : prices.seated();
    }

    /** Discounted standard ticket for a signed-in HTL account (at most one per account). */
    public BigDecimal student() {
        return prices.student();
    }
}
