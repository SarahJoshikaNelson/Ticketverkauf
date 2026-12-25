package org.acme.ball.dto;

import java.math.BigDecimal;
import java.util.List;

/** Event configuration plus everything currently held (all non-cancelled orders, verified or not). */
public record InventoryDto(List<String> halls, Prices prices, int standingCapacity, List<TableDto> tables,
                           int maxPerOrder, int maxSeatsPerOrder, int standingReserved, List<SeatDto> occupiedSeats,
                           BigDecimal printedTicketFee) {

    /**
     * {@code standingStudent}: one discounted standard ticket per signed-in HTL account. {@code evening}: the
     * evening box office (only shown). {@code seats}: surcharge per seat, by hall index (same order as
     * {@code halls}; {@code null} for a hall without sellable tables); a seat needs an admission ticket.
     */
    public record Prices(BigDecimal standing, BigDecimal standingStudent, BigDecimal evening, List<BigDecimal> seats) {
    }
}
