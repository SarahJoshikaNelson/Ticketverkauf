package org.acme.ball.service;

import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import jakarta.enterprise.context.ApplicationScoped;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Normalizer;
import java.util.Locale;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.PaymentDto;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.TicketOrder;

/** Bank-transfer details built from the {@code ball.payment.*} settings and the order's stored amount. */
@ApplicationScoped
public class PaymentService {

    private static final ZoneId VIENNA = ZoneId.of("Europe/Vienna");

    private final BallConfig.Payment config;

    public PaymentService(BallConfig config) {
        this.config = config.payment();
    }

    /**
     * When an order must be paid: the end of the day (Vienna) {@code deadline-days} after the
     * reservation, e.g. reserved on 15.12. 10:00 → due 22.12. 23:59:59.
     */
    public Instant dueAt(TicketOrder order) {
        return dueAt(order.createdAt);
    }

    public Instant dueAt(Instant reservedAt) {
        return reservedAt.atZone(VIENNA).toLocalDate().plusDays(config.deadlineDays())
            .atTime(LocalTime.MAX).atZone(VIENNA).toInstant();
    }

    public int deadlineDays() {
        return config.deadlineDays();
    }

    /** A unique, readable transfer reference derived from the order's database id. */
    public String newReference(TicketOrder order) {
        return "%s-%05d".formatted(config.referencePrefix(), order.id);
    }

    /** Payment details, or {@code null} while the e-mail is unconfirmed or the order is cancelled. */
    public PaymentDto details(TicketOrder order) {
        boolean payable = order.status == OrderStatus.PAYMENT || order.status == OrderStatus.PAID;
        if (!payable || order.paymentReference == null) {
            return null;
        }
        return new PaymentDto(iban(), config.bic(), config.recipient(), order.amount, order.paymentReference,
            purpose(order), epcQrPayload(order));
    }

    /** The Verwendungszweck: full name and booking number, e.g. {@code Max Muster BALL-1A2B3C4D}. */
    public static String purpose(TicketOrder order) {
        return order.name.trim() + " " + order.code;
    }

    /**
     * EPC069-12 SEPA credit transfer ("GiroCode"), version 002, character set 1 (UTF-8), lines
     * separated by LF and no trailing newline:
     * <pre>
     * BCD / 002 / 1 / SCT / BIC / recipient / IBAN / EUR&lt;amount&gt; / purpose code (empty) /
     * structured reference (empty) / remittance text (max. 140)
     * </pre>
     * The remittance text is the Verwendungszweck, transliterated to ASCII (ä → ae, …) so the QR code
     * needs no ECI header, which some banking apps cannot read.
     */
    public String epcQrPayload(TicketOrder order) {
        return epcQrPayload(order.amount, purpose(order));
    }

    /** The same GiroCode for any amount and Verwendungszweck (e.g. Vorball orders). */
    public String epcQrPayload(BigDecimal total, String purpose) {
        String amount = "EUR" + total.setScale(2, RoundingMode.HALF_UP).toPlainString();
        return String.join("\n", "BCD", "002", "1", "SCT", config.bic().trim(), truncate(config.recipient(), 70),
            iban(), amount, "", "", truncate(ascii(purpose), 140));
    }

    /** Bank-transfer details for any amount, reference and Verwendungszweck (e.g. Vorball orders). */
    public PaymentDto details(BigDecimal amount, String reference, String purpose) {
        return new PaymentDto(iban(), config.bic(), config.recipient(), amount, reference, purpose,
            epcQrPayload(amount, purpose));
    }

    private String iban() {
        return config.iban().replace(" ", "").toUpperCase(Locale.ROOT);
    }

    static String ascii(String s) {
        String t = s.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue")
            .replace("Ä", "Ae").replace("Ö", "Oe").replace("Ü", "Ue").replace("ß", "ss");
        t = Normalizer.normalize(t, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return t.replaceAll("[^\\x20-\\x7E]", "").replaceAll("\\s+", " ").trim();
    }

    private static String truncate(String s, int max) {
        String t = s.trim();
        return t.length() <= max ? t : t.substring(0, max);
    }
}
