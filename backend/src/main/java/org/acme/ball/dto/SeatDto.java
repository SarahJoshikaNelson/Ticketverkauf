package org.acme.ball.dto;

/** A seat position. {@code hall} is 0-based, {@code table} and {@code seat} are 1-based. */
public record SeatDto(int hall, int table, int seat) {
}
