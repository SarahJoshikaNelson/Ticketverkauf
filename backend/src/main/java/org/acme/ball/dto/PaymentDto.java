package org.acme.ball.dto;

import java.math.BigDecimal;

/**
 * Bank-transfer details for a confirmed order. {@code epcQrPayload} is the text of an EPC069-12
 * ("GiroCode") QR code; any QR generator turns it into a code banking apps can scan.
 */
public record PaymentDto(String iban, String bic, String recipient, BigDecimal amount, String reference,
                         String epcQrPayload) {
}
