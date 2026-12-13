package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import java.math.RoundingMode;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.PaymentDto;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.TicketOrder;

/** Bank-transfer details built from the {@code ball.payment.*} settings and the order's stored amount. */
@ApplicationScoped
public class PaymentService {

    private final BallConfig.Payment config;

    public PaymentService(BallConfig config) {
        this.config = config.payment();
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
        return new PaymentDto(config.iban(), config.bic(), config.recipient(), order.amount,
            order.paymentReference, epcQrPayload(order));
    }

    /**
     * EPC069-12 SEPA credit transfer payload, version 002, UTF-8: service tag, BIC, recipient, IBAN,
     * amount, empty purpose and structured reference, then the reference as remittance text.
     */
    String epcQrPayload(TicketOrder order) {
        String amount = "EUR" + order.amount.setScale(2, RoundingMode.UNNECESSARY).toPlainString();
        return String.join("\n", "BCD", "002", "1", "SCT", config.bic(), config.recipient(),
            config.iban().replace(" ", ""), amount, "", "", order.paymentReference);
    }
}
