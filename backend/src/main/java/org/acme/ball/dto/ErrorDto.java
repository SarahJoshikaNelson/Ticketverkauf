package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/** Error body. {@code seats} lists the conflicting seats on a {@code SEAT_TAKEN} conflict. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ErrorDto(String code, String message, List<SeatDto> seats) {
}
