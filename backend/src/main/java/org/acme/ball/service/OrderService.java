package org.acme.ball.service;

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
import org.acme.ball.dto.SeatDto;
import org.acme.ball.entity.AppUser;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.OrderStatus;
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
    private final MailSimulationService mail;
    private final PaymentService payment;
    private final BallConfig config;

    public OrderService(TicketOrderRepository orders, TicketCategoryRepository categories, SeatService seats,
                        AuthService auth, MailSimulationService mail, PaymentService payment, BallConfig config) {
        this.orders = orders;
        this.categories = categories;
        this.seats = seats;
        this.auth = auth;
        this.mail = mail;
        this.payment = payment;
        this.config = config;
    }

    // ---- public orders ------------------------------------------------------------------------

    /** Retrying with the same idempotency key returns the original order instead of booking twice. */
    @Transactional
    public OrderDto create(CreateOrderRequest req, String idempotencyKey) {
        if (idempotencyKey != null) {
            var existing = orders.findByIdempotencyKey(idempotencyKey);
            if (existing.isPresent()) {
                return toDto(existing.get());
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
                return toDto(existing.get());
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
        order.amount = category.price.multiply(BigDecimal.valueOf(qty));
        order.status = OrderStatus.EMAIL;
        order.createdAt = now;
        order.idempotencyKey = idempotencyKey;
        order.user = user;
        orders.persist(order);
        if (!locked.isEmpty()) {
            seats.reserve(locked, order, now.plus(Duration.ofMinutes(config.reservation().timeoutMinutes())));
        }
        mail.sendVerification(order);
        return toDto(order);
    }

    /** Public lookup. Sample bookings are only visible in the admin area. */
    @Transactional
    public OrderDto publicOrder(String code) {
        return toDto(findPublic(code));
    }

    @Transactional
    public List<OrderDto> publicOrders(List<String> codes) {
        return orders.findPublicByCodes(codes).stream().map(this::toDto).toList();
    }

    /**
     * Simulates the personal confirmation link from the verification e-mail: books the reserved
     * seats, generates the payment reference and sends the payment details. Every
     * {@link ApiException} here is thrown before the order is modified, so none needs a rollback.
     */
    @Transactional(dontRollbackOn = ApiException.class)
    public OrderDto verify(String code) {
        TicketOrder order = findPublic(code);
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

    /** Records a bank transfer. Idempotent: marking an already paid order again changes nothing. */
    @Transactional
    public OrderDto markPaid(String code) {
        TicketOrder order = find(code);
        if (order.status == OrderStatus.PAID) {
            return toDto(order);
        }
        if (order.status != OrderStatus.PAYMENT) {
            throw ApiException.conflict("NOT_PAYABLE",
                "Eine unbestätigte oder stornierte Reservierung kann nicht als bezahlt markiert werden.");
        }
        order.status = OrderStatus.PAID;
        return toDto(order);
    }

    /** Cancels an order and releases its seats/tickets. Idempotent. */
    @Transactional
    public OrderDto cancel(String code) {
        TicketOrder order = find(code);
        if (order.status != OrderStatus.CANCELLED) {
            order.status = OrderStatus.CANCELLED;
            seats.release(order);
        }
        return toDto(order);
    }

    // ---- helpers -------------------------------------------------------------------------------

    public OrderDto toDto(TicketOrder o) {
        return new OrderDto(o.code, o.name, o.email, o.mode, o.type(), o.qty,
            o.seats.stream().map(SeatService::toDto).toList(), o.amount, o.status,
            Timestamps.format(o.createdAt), o.seed, payment.details(o));
    }

    private TicketOrder find(String code) {
        return orders.findByCode(code).orElseThrow(() -> ApiException.notFound("Buchung nicht gefunden."));
    }

    private TicketOrder findPublic(String code) {
        return orders.findByCode(code).filter(o -> !o.seed)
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
