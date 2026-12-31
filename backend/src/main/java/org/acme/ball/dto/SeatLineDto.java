package org.acme.ball.dto;

import java.math.BigDecimal;

/** Seats of an order in one hall and the surcharge per seat at the time of the order. */
public record SeatLineDto(int hall, String hallName, int qty, BigDecimal unitPrice) {
}
