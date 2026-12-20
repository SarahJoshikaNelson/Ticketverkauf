package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.time.Instant;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.InventoryDto;
import org.acme.ball.entity.TicketCategory;
import org.acme.ball.entity.TicketType;
import org.acme.ball.repository.BallTableRepository;
import org.acme.ball.repository.SeatRepository;
import org.acme.ball.repository.TicketCategoryRepository;
import org.acme.ball.repository.TicketOrderRepository;

/** The hall layout, prices and current availability, all read from the database. */
@ApplicationScoped
public class InventoryService {

    private final TicketCategoryRepository categories;
    private final BallTableRepository tables;
    private final SeatRepository seatRepository;
    private final TicketOrderRepository orders;
    private final SeatService seats;
    private final BallConfig config;
    private final PricingService pricing;

    public InventoryService(TicketCategoryRepository categories, BallTableRepository tables,
                            SeatRepository seatRepository, TicketOrderRepository orders, SeatService seats,
                            BallConfig config, PricingService pricing) {
        this.categories = categories;
        this.tables = tables;
        this.seatRepository = seatRepository;
        this.orders = orders;
        this.seats = seats;
        this.config = config;
        this.pricing = pricing;
    }

    @Transactional
    public InventoryDto inventory(String clientToken) {
        TicketCategory standing = category(TicketType.STANDING);
        TicketCategory seated = category(TicketType.SEATED);
        return new InventoryDto(tables.hallNames(),
            new InventoryDto.Prices(pricing.regular(TicketType.STANDING), pricing.regular(TicketType.SEATED), pricing.student()),
            standing.quota, tables.maxTableNumber(), seatRepository.maxSeatNumber(), config.maxPerOrder(),
            orders.activeQuantity(TicketType.STANDING), seats.occupied(Instant.now(), clientToken), config.printedTicketFee());
    }

    private TicketCategory category(TicketType type) {
        return categories.findByType(type)
            .orElseThrow(() -> new IllegalStateException("Missing ticket category " + type));
    }
}
