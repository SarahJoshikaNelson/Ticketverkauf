package org.acme.ball.service;

import io.quarkus.logging.Log;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.CreateOrderRequest;
import org.acme.ball.dto.OrderDto;
import org.acme.ball.dto.PaymentDto;
import org.acme.ball.dto.SeatDto;
import org.acme.ball.entity.AppUser;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.PaymentMethod;
import org.acme.ball.entity.Seat;
import org.acme.ball.entity.TicketCategory;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.entity.TicketType;
import org.acme.ball.repository.TicketCategoryRepository;
import org.acme.ball.repository.TicketOrderRepository;

/**
 * Order lifecycle: placing an order (EMAIL), confirming its e-mail (PAYMENT), recording the
 * transfer (PAID) and cancelling. Placing an order row-locks its ticket category first, so the
 * availability check and the insert that follows are one atomic step across requests.
 */
@ApplicationScoped
public class OrderService {

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+$");

    private final TicketOrderRepository orders;
    private final TicketCategoryRepository categories;
    private final SeatService seats;
    private final AuthService auth;
    private final MailService mail;
    private final MailDeliveryService delivery;
    private final PaymentService payment;
    private final TicketService tickets;
    private final QrCodeService qr;
    private final BallConfig config;

    public OrderService(TicketOrderRepository orders, TicketCategoryRepository categories, SeatService seats,
                        AuthService auth, MailService mail, MailDeliveryService delivery, PaymentService payment, TicketService tickets,
                        QrCodeService qr, BallConfig config) {
        this.orders = orders;
        this.categories = categories;
        this.seats = seats;
        this.auth = auth;
        this.mail = mail;
        this.delivery = delivery;
        this.payment = payment;
        this.tickets = tickets;
        this.qr = qr;
        this.config = config;
    }

    // ---- public orders ------------------------------------------------------------------------

    private record Placed(OrderDto order, String email, MailTemplates.Content mail) {
    }

    /**
     * Places an order and e-mails the confirmation link. The order is committed first (releasing the
     * category lock before the slow SMTP call); if the mail then fails, the order is cancelled again,
     * its tickets are released and the caller gets the mail error. Retrying with the same idempotency
     * key returns the original order instead of booking twice.
     */
    public OrderDto create(CreateOrderRequest req, String idempotencyKey) {
        delivery.requireReady();
        Placed placed = QuarkusTransaction.requiringNew().call(() -> place(req, idempotencyKey));
        if (placed.mail() == null) {
            return placed.order();
        }
        try {
            delivery.send(placed.email(), placed.mail());
        } catch (MailDeliveryException e) {
            QuarkusTransaction.requiringNew().run(() -> discardUndelivered(placed.order().id()));
            throw e;
        }
        return placed.order();
    }

    /** Cancels an order whose confirmation mail could not be sent; a retry may reuse its key. */
    void discardUndelivered(String code) {
        orders.findByCode(code).ifPresent(order -> {
            order.status = OrderStatus.CANCELLED;
            order.idempotencyKey = null;
            seats.release(order);
            Log.warnf("Bestellung %s storniert, weil die Bestätigungs-E-Mail nicht versendet werden konnte", code);
        });
    }

    /** {@code mail} is {@code null} when an existing order was returned for a repeated idempotency key. */
    private Placed place(CreateOrderRequest req, String idempotencyKey) {
        if (idempotencyKey != null) {
            var existing = orders.findByIdempotencyKey(idempotencyKey);
            if (existing.isPresent()) {
                return new Placed(toDto(existing.get()), null, null);
            }
        }
        if (req == null || req.mode() == null || req.type() == null) {
            throw ApiException.badRequest("INVALID_ORDER", "Ticketart und Zugang sind erforderlich.");
        }
        String name = req.name() == null ? "" : req.name().trim();
        String email = req.email() == null ? "" : req.email().trim().toLowerCase(Locale.ROOT);
        if (name.isEmpty() || name.length() > 100) {
            throw ApiException.badRequest("INVALID_NAME", "Bitte gib deinen Namen an.");
        }
        if (email.length() > 180 || !EMAIL.matcher(email).matches()) {
            throw ApiException.badRequest("INVALID_EMAIL", "Bitte gib eine gültige E-Mail-Adresse an.");
        }
        if (!req.consent()) {
            throw ApiException.badRequest("CONSENT_REQUIRED", "Bitte bestätige die Datenschutzhinweise.");
        }
        AppUser user = req.mode() == BookingMode.STUDENT ? auth.requireLoggedIn(email) : null;
        int max = config.maxPerOrder();
        int qty = req.type() == TicketType.STANDING ? req.qty() : req.seats() == null ? 0 : req.seats().size();
        if (qty < 1 || qty > max) {
            throw req.type() == TicketType.STANDING
                ? ApiException.badRequest("INVALID_QUANTITY", "Pro Buchung sind 1 bis %d Tickets möglich.".formatted(max))
                : ApiException.badRequest("INVALID_SEATS", "Bitte wähle 1 bis %d gültige Sitzplätze.".formatted(max));
        }

        TicketCategory category = categories.findByTypeForUpdate(req.type())
            .orElseThrow(() -> new IllegalStateException("Missing ticket category " + req.type()));
        // A concurrent retry may have committed while we waited for the lock.
        if (idempotencyKey != null) {
            var existing = orders.findByIdempotencyKey(idempotencyKey);
            if (existing.isPresent()) {
                return new Placed(toDto(existing.get()), null, null);
            }
        }

        Instant now = Instant.now();
        List<Seat> locked = List.of();
        if (req.type() == TicketType.STANDING) {
            if (qty > category.quota - orders.activeQuantity(TicketType.STANDING)) {
                throw ApiException.conflict("STANDING_UNAVAILABLE",
                    "Für diese Auswahl sind zu wenige Standard-Tickets verfügbar.");
            }
        } else {
            seats.releaseExpired(now);
            locked = seats.lockRequested(req.seats());
            List<SeatDto> taken = seats.unavailable(locked, now);
            if (!taken.isEmpty()) {
                throw new ApiException(409, "SEAT_TAKEN",
                    "Ein Platz ist inzwischen belegt. Bitte prüfe deine Auswahl.", taken);
            }
        }

        TicketOrder order = new TicketOrder();
        order.code = newCode();
        order.name = name;
        order.email = email;
        order.mode = req.mode();
        order.category = category;
        order.qty = qty;
        order.printed = req.printed();
        order.printFee = req.printed()
            ? config.printedTicketFee().multiply(BigDecimal.valueOf(qty)) : BigDecimal.ZERO;
        order.amount = category.price.multiply(BigDecimal.valueOf(qty)).add(order.printFee);
        order.status = OrderStatus.EMAIL;
        order.createdAt = now;
        order.idempotencyKey = idempotencyKey;
        order.user = user;
        orders.persist(order);
        if (!locked.isEmpty()) {
            seats.reserve(locked, order, now.plus(Duration.ofMinutes(config.reservation().timeoutMinutes())));
        }
        return new Placed(toDto(order), order.email, mail.prepareVerification(order));
    }

    /** Public lookup by booking number. */
    @Transactional
    public OrderDto publicOrder(String code) {
        return toDto(findPublic(code));
    }

    @Transactional
    public List<OrderDto> publicOrders(List<String> codes) {
        return orders.findPublicByCodes(codes).stream().map(this::toDto).toList();
    }

    /**
     * The personal confirmation link from the first e-mail: books the reserved seats, generates the
     * payment reference and e-mails the invoice. Every {@link ApiException} here is thrown before the
     * order is modified, so none needs a rollback; a failed invoice mail
     * ({@link MailDeliveryException}) rolls everything back, so the link can simply be opened again.
     */
    @Transactional(dontRollbackOn = ApiException.class)
    public OrderDto verify(String code) {
        delivery.requireReady();
        TicketOrder order = lock(code);
        // Expire overdue holds now rather than on the next scheduler run; this change is kept (and
        // committed) even though the request then fails with RESERVATION_EXPIRED.
        seats.releaseExpired(Instant.now());
        if (order.status == OrderStatus.CANCELLED && order.holdExpired) {
            throw reservationExpired();
        }
        if (order.status != OrderStatus.EMAIL) {
            throw ApiException.conflict("ALREADY_PROCESSED", "Diese Reservierung wurde bereits bearbeitet.");
        }
        if (order.type() == TicketType.SEATED) {
            if (seats.reservationExpired(order, Instant.now())) {
                throw reservationExpired();
            }
            seats.book(order);
        }
        order.status = OrderStatus.PAYMENT;
        order.paymentReference = payment.newReference(order);
        mail.sendPaymentDetails(order);
        return toDto(order);
    }

    // ---- admin ---------------------------------------------------------------------------------

    @Transactional
    public List<OrderDto> allOrders() {
        return orders.findAllWithSeats().stream().map(this::toDto).toList();
    }

    /**
     * Records a bank transfer and e-mails the tickets. If the ticket mail fails, the order stays
     * unpaid (rollback) and the admin can try again. Idempotent: marking an already paid order again
     * changes nothing and sends no second ticket mail.
     */
    @Transactional
    public OrderDto markPaid(String code, PaymentMethod method) {
        TicketOrder order = lock(code);
        if (order.status == OrderStatus.PAID) {
            return toDto(order);
        }
        if (order.status != OrderStatus.PAYMENT) {
            throw ApiException.conflict("NOT_PAYABLE",
                "Eine unbestätigte oder stornierte Reservierung kann nicht als bezahlt markiert werden.");
        }
        order.status = OrderStatus.PAID;
        order.paidAt = Instant.now();
        order.paymentMethod = method == null ? PaymentMethod.TRANSFER : method;
        mail.sendTickets(order);
        return toDto(order);
    }

    /** Cancels an order and releases its seats/tickets. Idempotent. */
    @Transactional
    public OrderDto cancel(String code) {
        TicketOrder order = lock(code);
        if (order.status != OrderStatus.CANCELLED) {
            order.status = OrderStatus.CANCELLED;
            seats.release(order);
        }
        return toDto(order);
    }

    /** QR code PNG of one ticket of a paid order. */
    @Transactional
    public byte[] ticketQr(String code, String ticketId) {
        TicketOrder order = findPublic(code);
        return tickets.find(order, ticketId)
            .map(t -> qr.png(TicketService.qrPayload(t.id())))
            .orElseThrow(() -> ApiException.notFound("Ticket nicht gefunden."));
    }

    /** GiroCode (EPC QR code) PNG of a confirmed, not yet cancelled order. */
    @Transactional
    public byte[] paymentQr(String code) {
        PaymentDto details = payment.details(findPublic(code));
        if (details == null) {
            throw ApiException.notFound("Für diese Reservierung gibt es noch keine Zahlungsdaten.");
        }
        return qr.png(details.epcQrPayload());
    }

    // ---- helpers -------------------------------------------------------------------------------

    public OrderDto toDto(TicketOrder o) {
        return new OrderDto(o.code, o.name, o.email, o.mode, o.type(), o.qty,
            o.seats.stream().map(SeatService::toDto).toList(), o.printed, o.printFee, o.amount, o.status,
            Timestamps.format(o.createdAt), o.paidAt == null ? null : Timestamps.format(o.paidAt), o.paymentMethod,
            payment.details(o), tickets.tickets(o));
    }

    private TicketOrder find(String code) {
        return orders.findByCode(code).orElseThrow(() -> ApiException.notFound("Buchung nicht gefunden."));
    }

    private TicketOrder lock(String code) {
        return orders.findByCodeForUpdate(code)
            .orElseThrow(() -> ApiException.notFound("Diese Reservierung wurde nicht gefunden."));
    }

    private TicketOrder findPublic(String code) {
        return orders.findByCode(code)
            .orElseThrow(() -> ApiException.notFound("Diese Reservierung wurde nicht gefunden."));
    }

    private String newCode() {
        String code;
        do {
            code = "BALL-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        } while (orders.existsByCode(code));
        return code;
    }

    private static ApiException reservationExpired() {
        return ApiException.conflict("RESERVATION_EXPIRED",
            "Deine Reservierung ist abgelaufen und die Plätze wurden wieder freigegeben. Bitte buche erneut.");
    }
}
