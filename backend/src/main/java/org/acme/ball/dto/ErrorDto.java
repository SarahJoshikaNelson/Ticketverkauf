package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/**
 * Error body. On a {@code SEAT_TAKEN} conflict {@code tables} lists the tables with too few free
 * seats and how many are still free there.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ErrorDto(String code, String message, List<TableSeatsDto> tables) {
}
