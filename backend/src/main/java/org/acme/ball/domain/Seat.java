package org.acme.ball.domain;

/** A seat position. {@code hall} is 0-based, {@code table} and {@code seat} are 1-based. */
public record Seat(int hall, int table, int seat) {
}
