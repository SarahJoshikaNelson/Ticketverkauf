package org.acme.ball.dto;

import java.math.BigDecimal;

/**
 * One Vorball category ({@code event} or {@code season}). {@code reserved}: cards held by
 * non-cancelled orders (paid or awaiting payment); {@code remaining} = capacity − reserved.
 */
public record VorballCategoryDto(String type, String name, String description, BigDecimal price, int capacity,
                                 int reserved, int remaining) {
}
