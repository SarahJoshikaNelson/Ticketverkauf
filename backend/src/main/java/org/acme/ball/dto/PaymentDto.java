package org.acme.ball.dto;

import java.math.BigDecimal;

/**
 * Bank-transfer details for a confirmed order. {@code purpose} is the Verwendungszweck the customer
 * must use (full name + booking number); {@code reference} is the invoice number. {@code epcQrPayload}
 * is the text of the EPC069-12 ("GiroCode") QR code, served as PNG at {@code /api/orders/<id>/payment-qr}.
 */
public record PaymentDto(String iban, String bic, String recipient, BigDecimal amount, String reference,
                         String purpose, String epcQrPayload) {
}
