package org.acme.ball.dto;

/**
 * A number of seats at one table: {@code hall} is 0-based, {@code table} is the venue's table
 * number. Guests choose tables and counts; the server assigns the seats. In a 409
 * {@code SEAT_TAKEN} body, {@code qty} is the number of seats still free at that table.
 */
public record TableSeatsDto(int hall, int table, int qty) {
}
