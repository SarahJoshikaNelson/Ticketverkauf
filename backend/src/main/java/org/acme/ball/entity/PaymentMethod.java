package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * How a paid order was paid: bank transfer (IBAN/GiroCode), cash at the ticket sale, {@code COMMITTEE}
 * (Maturaball committee: nothing is paid, the tickets are still e-mailed; counts as 0 € revenue) or
 * {@code FREE} (a Vorball card from a Maturanten gratis link; set only by that order, never by an admin).
 */
public enum PaymentMethod {
    @JsonProperty("transfer") TRANSFER,
    @JsonProperty("cash") CASH,
    @JsonProperty("committee") COMMITTEE,
    @JsonProperty("free") FREE;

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

    /** Money actually came in (not a committee or gratis ticket). */
    public boolean paysMoney() {
        return this == TRANSFER || this == CASH;
    }
}
