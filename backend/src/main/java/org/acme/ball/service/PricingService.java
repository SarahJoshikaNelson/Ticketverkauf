package org.acme.ball.service;

import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import org.acme.ball.config.BallConfig;
import org.acme.ball.repository.BallTableRepository;

/**
 * Prices from {@code ball.prices.*}: the admission ticket (standard / HTL student), the evening box
 * office price (only shown) and the seat surcharge per hall, which comes on top of an admission
 * ticket. The server alone computes every amount; prices sent by a client are never used.
 */
@ApplicationScoped
public class PricingService {

    private final BallConfig.Prices prices;
    private final BallTableRepository tables;

    public PricingService(BallConfig config, BallTableRepository tables) {
        this.prices = config.prices();
        this.tables = tables;
    }

    /** Every hall with sellable tables needs a seat price; a missing one stops the start. */
    void checkHallPrices(@Observes StartupEvent event) {
        List<String> missing = tables.sellableHallNames().stream()
            .filter(h -> !prices.hall().containsKey(key(h))).toList();
        if (!missing.isEmpty()) {
            throw new IllegalStateException("Sitzplatzpreis fehlt für: " + String.join(", ", missing)
                + " (ball.prices.hall." + key(missing.getFirst()) + "=…)");
        }
    }

    /** Regular admission ticket. */
    public BigDecimal standard() {
        return prices.standard();
    }

    /** Discounted standard ticket for a signed-in HTL account (at most one per account). */
    public BigDecimal student() {
        return prices.student();
    }

    /** Evening box office (only shown on the website). */
    public BigDecimal evening() {
        return prices.evening();
    }

    /** Seat surcharge per seat in a hall. */
    public BigDecimal seat(String hallName) {
        BigDecimal price = prices.hall().get(key(hallName));
        if (price == null) {
            throw new IllegalStateException("Sitzplatzpreis fehlt für " + hallName);
        }
        return price;
    }

    /** Cheapest seat surcharge ("Sitzplatz ab …"). */
    public BigDecimal lowestSeat() {
        return prices.hall().values().stream().min(BigDecimal::compareTo).orElse(BigDecimal.ZERO);
    }

    /** {@code Roter Saal} → {@code roter-saal}. */
    public static String key(String hallName) {
        return hallName.strip().toLowerCase(Locale.ROOT).replaceAll("\\s+", "-");
    }
}
