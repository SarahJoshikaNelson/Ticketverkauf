package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * How a paid order was paid: bank transfer (IBAN/GiroCode), cash at the ticket sale, {@code COMMITTEE}
 * (Maturaball committee: nothing is paid, the tickets are still e-mailed; counts as 0 € revenue).
 * The Vorball only takes {@code TRANSFER}.
 */
public enum PaymentMethod {
    @JsonProperty("transfer") TRANSFER,
    @JsonProperty("cash") CASH,
    @JsonProperty("committee") COMMITTEE;

    /** {@code transfer}/{@code cash}/{@code committee}; {@code null} or blank means transfer. */
    public static PaymentMethod parse(String value) {
        if (value == null || value.isBlank() || value.equalsIgnoreCase("transfer")) {
            return TRANSFER;
        }
        if (value.equalsIgnoreCase("cash")) {
            return CASH;
        }
        if (value.equalsIgnoreCase("committee")) {
            return COMMITTEE;
        }
        throw org.acme.ball.service.ApiException.badRequest("INVALID_PAYMENT_METHOD",
            "Zahlungsart muss 'transfer', 'cash' oder 'committee' sein.");
    }
}
