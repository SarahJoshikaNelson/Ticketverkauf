package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import org.acme.ball.entity.CheckInResult;
import org.acme.ball.entity.TicketType;

/**
 * Answer to a scan at the entrance. {@code unknown} carries only the result; {@code seatLabel} is only
 * set for seated tickets and {@code checkedInAt} once the ticket has been scanned in.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record CheckInDto(CheckInResult result, String ticketNumber, TicketType category, String seatLabel,
                         String name, Instant checkedInAt) {
}
