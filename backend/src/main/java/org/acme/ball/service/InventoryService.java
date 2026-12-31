package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.InventoryDto;
import org.acme.ball.dto.TableDto;
import org.acme.ball.entity.BallTable;
import org.acme.ball.entity.TicketCategory;
import org.acme.ball.entity.TicketType;
import org.acme.ball.repository.BallTableRepository;
import org.acme.ball.repository.TicketCategoryRepository;
import org.acme.ball.repository.TicketOrderRepository;

/** The hall layout, prices and current availability, all read from the database. */
@ApplicationScoped
public class InventoryService {

    private final TicketCategoryRepository categories;
    private final BallTableRepository tables;
    private final TicketOrderRepository orders;
    private final SeatService seats;
    private final BallConfig config;
    private final PricingService pricing;

    public InventoryService(TicketCategoryRepository categories, BallTableRepository tables,
                            TicketOrderRepository orders, SeatService seats, BallConfig config,
                            PricingService pricing) {
        this.categories = categories;
        this.tables = tables;
        this.orders = orders;
        this.seats = seats;
        this.config = config;
        this.pricing = pricing;
    }

    @Transactional
    public InventoryDto inventory(String clientToken) {
        TicketCategory standing = category(TicketType.STANDING);
        TicketCategory seated = category(TicketType.SEATED);
        List<String> halls = tables.hallNames();
        List<String> sellable = tables.sellableHallNames();
        List<BigDecimal> seatPrices = halls.stream().map(h -> sellable.contains(h) ? pricing.seat(h) : null).toList();
        return new InventoryDto(halls,
            new InventoryDto.Prices(pricing.standard(), pricing.student(), pricing.evening(), seatPrices),
            standing.quota, tables.layout().stream().map(InventoryService::toDto).toList(), config.maxPerOrder(),
            config.maxSeatsPerOrder(),
            orders.activeQuantity(TicketType.STANDING), seats.occupied(Instant.now(), clientToken), config.printedTicketFee());
    }

    private static TableDto toDto(BallTable t) {
        return new TableDto(t.hallIndex, t.tableNumber, t.label, t.sellable, t.posX, t.posY, t.rotation,
            t.seatsTop, t.seatsRight, t.seatsBottom, t.seatsLeft);
    }

    private TicketCategory category(TicketType type) {
        return categories.findByType(type)
            .orElseThrow(() -> new IllegalStateException("Missing ticket category " + type));
    }
}
