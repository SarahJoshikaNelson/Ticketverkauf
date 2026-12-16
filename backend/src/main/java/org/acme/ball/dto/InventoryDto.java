package org.acme.ball.dto;

import java.math.BigDecimal;
import java.util.List;

/** Event configuration plus everything currently held (all non-cancelled orders, verified or not). */
public record InventoryDto(List<String> halls, Prices prices, int standingCapacity, int tablesPerHall,
                           int seatsPerTable, int maxPerOrder, int standingReserved, List<SeatDto> occupiedSeats,
                           BigDecimal printedTicketFee) {

    /** {@code standingStudent}: one discounted standard ticket per signed-in HTL account. */
    public record Prices(BigDecimal standing, BigDecimal seated, BigDecimal standingStudent) {
    }
}
