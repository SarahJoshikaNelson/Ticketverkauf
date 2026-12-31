package org.acme.ball.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.math.BigDecimal;

/** Seats of one order in one hall, with the surcharge per seat at the time of the order. */
@Embeddable
public class SeatLine {

    @Column(name = "hall_index", nullable = false)
    public int hallIndex;

    @Column(name = "hall_name", nullable = false, length = 60)
    public String hallName;

    @Column(nullable = false)
    public int qty;

    @Column(name = "unit_price", nullable = false, precision = 10, scale = 2)
    public BigDecimal unitPrice;

    public SeatLine() {
    }

    public SeatLine(int hallIndex, String hallName, int qty, BigDecimal unitPrice) {
        this.hallIndex = hallIndex;
        this.hallName = hallName;
        this.qty = qty;
        this.unitPrice = unitPrice;
    }

    public BigDecimal total() {
        return unitPrice.multiply(BigDecimal.valueOf(qty));
    }
}
