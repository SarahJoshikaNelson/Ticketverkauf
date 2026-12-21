package org.acme.ball.dto;

/**
 * A table in the hall plan. {@code x}/{@code y} is its centre in seat widths, {@code rotation} is
 * clockwise in degrees, {@code top}…{@code left} are the seats on each side (numbered clockwise from
 * the top-left). Tables that are not {@code sellable} (e.g. the teachers' table) cannot be booked.
 */
public record TableDto(int hall, int number, String label, boolean sellable, double x, double y, int rotation,
                       int top, int right, int bottom, int left) {
}
