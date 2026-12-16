package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** How a paid order was paid: bank transfer (IBAN/GiroCode) or cash at the ticket sale. */
public enum PaymentMethod {
    @JsonProperty("transfer") TRANSFER,
    @JsonProperty("cash") CASH;

    /** {@code transfer}/{@code cash}; {@code null} or blank means transfer. */
    public static PaymentMethod parse(String value) {
        if (value == null || value.isBlank() || value.equalsIgnoreCase("transfer")) {
            return TRANSFER;
        }
        if (value.equalsIgnoreCase("cash")) {
            return CASH;
        }
        throw org.acme.ball.service.ApiException.badRequest("INVALID_PAYMENT_METHOD",
            "Zahlungsart muss 'transfer' oder 'cash' sein.");
    }
}
