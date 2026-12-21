package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Public settings for the frontend. {@code presaleStart}/{@code presaleEnd} are ISO timestamps
 * (Vienna offset), absent when not configured; {@code presaleStatus} is {@code NOT_STARTED},
 * {@code ACTIVE} or {@code ENDED} right now.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ConfigDto(String presaleStart, String presaleEnd, String presaleStatus, String supportEmail,
                        int paymentDeadlineDays, String keycloakIssuer, String keycloakClientId) {
}
