package org.acme.ball.dto;

import java.util.List;

/** {@code GET /api/vorball/availability}: the event ({@code date} ISO, Vienna) and both categories. */
public record VorballAvailabilityDto(String date, String venue, int maxPerOrder, int paymentDeadlineDays,
                                     List<VorballCategoryDto> categories) {
}
