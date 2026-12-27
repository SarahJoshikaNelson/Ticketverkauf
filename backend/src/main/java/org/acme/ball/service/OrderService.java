package org.acme.ball.service;

import io.quarkus.logging.Log;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.math.BigDecimal;
import org.acme.ball.dto.OrderRefDto;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.CreateOrderRequest;
import org.acme.ball.dto.OrderDto;
import org.acme.ball.dto.PaymentDto;
import org.acme.ball.dto.SeatLineDto;
import org.acme.ball.dto.TableSeatsDto;
import org.acme.ball.entity.BookingMode;
import org.acme.ball.entity.OrderStatus;
import org.acme.ball.entity.PaymentMethod;
import org.acme.ball.entity.PresaleToken;
import org.acme.ball.entity.Seat;
import org.acme.ball.entity.SeatLine;
import org.acme.ball.entity.Ticket;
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
    private final MailService mail;
    private final MailDeliveryService delivery;
    private final PaymentService payment;
    private final TicketService tickets;
    private final QrCodeService qr;
    private final BallConfig config;
    private final PresaleService presale;
    private final PricingService pricing;
    private final SaleModeService saleMode;

    public OrderService(TicketOrderRepository orders, TicketCategoryRepository categories, SeatService seats,
                        MailService mail, MailDeliveryService delivery, PaymentService payment, TicketService tickets,
                        QrCodeService qr, BallConfig config, PresaleService presale, PricingService pricing,
                        SaleModeService saleMode) {
        this.orders = orders;
        this.categories = categories;
        this.seats = seats;
        this.mail = mail;
        this.delivery = delivery;
        this.payment = payment;
        this.tickets = tickets;
        this.qr = qr;
        this.config = config;
        this.presale = presale;
        this.pricing = pricing;
        this.saleMode = saleMode;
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
    public OrderDto create(CreateOrderRequest req, String idempotencyKey, Optional<HtlAccount> account) {
        return create(req, idempotencyKey, account, Optional.empty());
    }

    /** As above; a confirmed guest address is used as the order's e-mail address. */
    public OrderDto create(CreateOrderRequest req, String idempotencyKey, Optional<HtlAccount> account,
                           Optional<GuestRef> guestAccount) {
        delivery.requireReady();
        Placed placed = QuarkusTransaction.requiringNew().call(() -> place(req, idempotencyKey, account, guestAccount));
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
        seats.lockSeatPlan();
        orders.findByCode(code).ifPresent(order -> {
            order.status = OrderStatus.CANCELLED;
            order.idempotencyKey = null;
            seats.release(order);
            saleMode.free(code); // lock order: seat plan → order → presale token
            Log.warnf("Bestellung %s storniert, weil die Bestätigungs-E-Mail nicht versendet werden konnte", code);
        });
    }

    /** {@code mail} is {@code null} when an existing order was returned for a repeated idempotency key. */
    private Placed place(CreateOrderRequest req, String idempotencyKey, Optional<HtlAccount> account,
                         Optional<GuestRef> guestAccount) {
        if (idempotencyKey != null) {
            var existing = orders.findByIdempotencyKey(idempotencyKey);
            if (existing.isPresent()) {
                return new Placed(toDto(existing.get()), null, null);
            }
        }
        presale.requireOpen(Instant.now());
        // Sale mode gate (COMING_SOON / PRESALE invite link); checked again under the lock below.
        saleMode.requireCanBuy(req == null ? null : req.presaleToken());
        if (req == null || req.mode() == null) {
            throw ApiException.badRequest("INVALID_ORDER", "Ticketauswahl und Zugang sind erforderlich.");
        }
        int standingQty = req.standingTickets();
        List<TableSeatsDto> requestedTables = req.tableList();
        // Student mode = signed in with the HTL Keycloak account; the order goes to the account's address.
        HtlAccount buyer = null;
        if (req.mode() == BookingMode.STUDENT || req.studentDiscount()) {
            // Guests (no valid HTL token) only get regular tickets.
            buyer = account.orElseThrow(() -> new ApiException(401, "LOGIN_REQUIRED",
                "Das Schüler-Ticket gibt es nur mit HTL-Login. Als Gast kannst du reguläre Tickets bestellen."));
        }
        if (req.studentDiscount() && standingQty < 1) {
            throw ApiException.badRequest("DISCOUNT_NOT_AVAILABLE",
                "Das vergünstigte Schüler-Ticket gibt es nur als Standard-Ticket.");
        }
        String name = req.name() == null ? "" : req.name().trim();
        GuestRef guestBuyer = buyer == null ? guestAccount.orElse(null) : null;
        String email = buyer != null && buyer.email() != null ? buyer.email()
            : guestBuyer != null ? guestBuyer.email()
            : req.email() == null ? "" : req.email();
        email = email.trim().toLowerCase(Locale.ROOT);
        if (name.isEmpty() || name.length() > 100) {
            throw ApiException.badRequest("INVALID_NAME", "Bitte gib deinen Namen an.");
        }
        if (email.length() > 180 || !EMAIL.matcher(email).matches()) {
            throw ApiException.badRequest("INVALID_EMAIL", "Bitte gib eine gültige E-Mail-Adresse an.");
        }
        if (!req.consent()) {
            throw ApiException.badRequest("CONSENT_REQUIRED", "Bitte bestätige die Datenschutzhinweise.");
        }
        int max = config.maxPerOrder();
        int maxSeats = config.maxSeatsPerOrder();
        if (requestedTables.stream().anyMatch(t -> t == null || t.qty() < 1)) {
            throw ApiException.badRequest("INVALID_SEATS", "Bitte wähle gültige Tische und Plätze.");
        }
        int seatedQty = requestedTables.stream().mapToInt(TableSeatsDto::qty).sum();
        int qty = standingQty + seatedQty;
        if (standingQty < 0 || standingQty > max) {
            throw ApiException.badRequest("INVALID_QUANTITY", "Pro Buchung sind bis zu %d Tickets möglich.".formatted(max));
        }
        if (seatedQty > maxSeats) {
            throw ApiException.badRequest("INVALID_SEATS",
                "Pro Buchung sind bis zu %d Sitzplätze möglich.".formatted(maxSeats));
        }
        // A seat is a surcharge on top of admission: an order with seats needs a standard ticket.
        if (seatedQty > 0 && standingQty < 1) {
            throw ApiException.badRequest("STANDARD_TICKET_REQUIRED",
                "Sitzplätze gibt es nur zusätzlich zu einem Ticket. Bitte wähle mindestens 1 Standard-Ticket.");
        }
        if (qty < 1) {
            throw ApiException.badRequest("INVALID_QUANTITY", "Bitte wähle mindestens 1 Ticket.");
        }

        // Lock order (see SeatService): STANDING category row before SEATED, then the seats. No other
        // transaction locks SEATED and then STANDING, so a mixed order cannot deadlock. For seats the
        // SEATED row is the seat plan lock, so the seat checks below run strictly one booking at a time.
        TicketCategory standing = standingQty > 0 ? lockCategory(TicketType.STANDING) : null;
        if (seatedQty > 0) {
            lockCategory(TicketType.SEATED);
        }
        // A concurrent retry may have committed while we waited for the lock.
        if (idempotencyKey != null) {
            var existing = orders.findByIdempotencyKey(idempotencyKey);
            if (existing.isPresent()) {
                return new Placed(toDto(existing.get()), null, null);
            }
        }

        // Printed cards: room in the printed number range (its counter row, locked after the categories).
        if (req.printed()) {
            tickets.reservePrintedNumbers(Math.max(standingQty, seatedQty));
        }

        // PRESALE: the invite link, row-locked after the category locks, so two parallel orders with
        // the same link cannot both use it.
        PresaleToken presaleToken = saleMode.lockForOrder(req.presaleToken());

        // One student ticket per account across all active orders. Checked under the STANDING
        // category lock taken above, so two parallel orders of the same account cannot both get it.
        int studentTickets = 0;
        if (req.studentDiscount()) {
            if (orders.hasActiveStudentDiscount(buyer.subject())) {
                throw ApiException.conflict("STUDENT_DISCOUNT_USED", "Du hast dein vergünstigtes Schüler-Ticket "
                    + "bereits gebucht. Weitere Tickets kosten regulär " + MailTemplates.money(pricing.standard()) + ".");
            }
            studentTickets = 1;
        }

        Instant now = Instant.now();
        if (standing != null && standingQty > standing.quota - orders.activeQuantity(TicketType.STANDING)) {
            throw ApiException.conflict("STANDING_UNAVAILABLE",
                "Für diese Auswahl sind zu wenige Standard-Tickets verfügbar.");
        }
        List<Seat> locked = List.of();
        if (seatedQty > 0) {
            seats.releaseExpired(now);
            // The server assigns the seats under their row locks. The session's own holds count as
            // free and are preferred, so the hold becomes this order's reservation.
            locked = seats.allocate(requestedTables, req.clientToken(), now);
        }

        TicketOrder order = new TicketOrder();
        order.code = newCode();
        order.accessToken = UUID.randomUUID().toString();
        order.emailKey = UUID.randomUUID().toString();
        order.name = name;
        order.email = email;
        order.mode = req.mode();
        order.qty = qty;
        order.standingQty = standingQty;
        order.seatedQty = seatedQty;
        order.printed = req.printed();
        // Always computed here from the configured prices, never taken from the client.
        order.standingUnitPrice = standingQty > 0 ? pricing.standard() : null;
        order.seatLines = seatLines(locked);
        order.seatedAmount = order.seatLines.stream().map(SeatLine::total).reduce(BigDecimal.ZERO, BigDecimal::add);
        // One printed card per card of the order (see TicketOrder.cards).
        order.printFee = req.printed()
            ? config.printedTicketFee().multiply(BigDecimal.valueOf(order.cards())) : BigDecimal.ZERO;
        order.studentTickets = studentTickets;
        order.studentUnitPrice = studentTickets > 0 ? pricing.student() : null;
        order.amount = times(order.standingUnitPrice, standingQty - studentTickets)
            .add(times(order.studentUnitPrice, studentTickets))
            .add(order.seatedAmount)
            .add(order.printFee);
        order.keycloakSubject = buyer == null ? null : buyer.subject();
        order.status = OrderStatus.EMAIL;
        order.createdAt = now;
        order.idempotencyKey = idempotencyKey;
        orders.persist(order);
        if (presaleToken != null) {
            saleMode.use(presaleToken, order.code, now);
        }
        if (!locked.isEmpty()) {
            seats.reserve(locked, order, now.plus(Duration.ofMinutes(config.reservation().timeoutMinutes())));
        }
        return new Placed(toDto(order), order.email, mail.prepareVerification(order));
    }

    /** The allocated seats per hall (hall order) with the hall's current seat surcharge. */
    private List<SeatLine> seatLines(List<Seat> allocated) {
        Map<Integer, SeatLine> byHall = new java.util.TreeMap<>();
        for (Seat s : allocated) {
            byHall.computeIfAbsent(s.table.hallIndex,
                h -> new SeatLine(h, s.table.hallName, 0, pricing.seat(s.table.hallName))).qty++;
        }
        return new ArrayList<>(byHall.values());
    }

    /** One order, for whoever may see it (access token, owning HTL account or admin); else 404. */
    @Transactional
    public OrderDto publicOrder(String code, OrderViewer viewer) {
        return toDto(visible(code, viewer));
    }


    /** The orders this browser placed or opened (booking number + access token each); others are skipped. */
    @Transactional
    public List<OrderDto> ordersByRefs(List<OrderRefDto> refs) {
        if (refs == null || refs.isEmpty()) {
            return List.of();
        }
        return refs.stream().limit(50)
            .flatMap(r -> orders.findByCode(r == null ? null : r.id()).stream()
                .filter(o -> mayView(o, OrderViewer.withToken(r.token()))))
            .distinct().map(this::toDto).toList();
    }

    /** "Meine Tickets" of a signed-in HTL account, newest first. */
    @Transactional
    public List<OrderDto> myOrders(HtlAccount account) {
        return orders.findByKeycloakSubject(account.subject()).stream().map(this::toDto).toList();
    }

    /** "Meine Tickets" of a guest: every order of the confirmed e-mail address, newest first. */
    @Transactional
    public List<OrderDto> myOrders(GuestRef guest) {
        return orders.findByEmail(guest.email()).stream().map(this::toDto).toList();
    }


    /**
     * The personal confirmation link from the first e-mail: books the reserved seats, generates the
     * payment reference and e-mails the invoice. Every {@link ApiException} here is thrown before the
     * order is modified, so none needs a rollback; a failed invoice mail
     * ({@link MailDeliveryException}) rolls everything back, so the link can simply be opened again.
     */
    @Transactional(dontRollbackOn = ApiException.class)
    public OrderDto verify(String code, OrderViewer viewer) {
        delivery.requireReady();
        seats.lockSeatPlan(); // lock order: seat plan → order → seats (see SeatService)
        TicketOrder order = lock(code);
        requireView(order, viewer);
        // Expire overdue holds now rather than on the next scheduler run; this change is kept (and
        // committed) even though the request then fails with RESERVATION_EXPIRED.
        seats.releaseExpired(Instant.now());
        if (order.status == OrderStatus.CANCELLED && order.holdExpired) {
            throw reservationExpired();
        }
        if (order.status != OrderStatus.EMAIL) {
            throw ApiException.conflict("ALREADY_PROCESSED", "Diese Reservierung wurde bereits bearbeitet.");
        }
        if (order.hasSeats()) {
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
        List<TicketOrder> all = orders.findAllWithSeats();
        Map<Long, List<Ticket>> issued = tickets.issuedByOrder(all.stream().map(o -> o.id).toList());
        return all.stream().map(o -> toDto(o, issued.getOrDefault(o.id, List.of()))).toList();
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
        tickets.issue(order);
        mail.sendTickets(order);
        return toDto(order);
    }

    /**
     * Cancels every order that is still unpaid (status EMAIL or PAYMENT) after its payment deadline
     * and frees its seats. Lock order: seat plan, then each order (status re-checked under the lock,
     * so a payment recorded at the same moment wins).
     *
     * @return the booking numbers that were cancelled
     */
    @Transactional
    public List<String> cancelOverdue(Instant now) {
        seats.lockSeatPlan();
        Instant reservedBefore = now.minus(Duration.ofDays(payment.deadlineDays()));
        List<String> cancelled = new java.util.ArrayList<>();
        for (String code : orders.findUnpaidCodesReservedBefore(reservedBefore)) {
            TicketOrder order = lock(code);
            boolean unpaid = order.status == OrderStatus.EMAIL || order.status == OrderStatus.PAYMENT;
            if (unpaid && now.isAfter(payment.dueAt(order))) {
                order.status = OrderStatus.CANCELLED;
                seats.release(order);
                cancelled.add(code);
            }
        }
        if (!cancelled.isEmpty()) {
            Log.infof("Zahlungsfrist abgelaufen, storniert: %s", cancelled);
        }
        return cancelled;
    }

    /** Cancels an order and releases its seats/tickets. Idempotent. */
    @Transactional
    public OrderDto cancel(String code) {
        seats.lockSeatPlan(); // lock order: seat plan → order → seats (see SeatService)
        TicketOrder order = lock(code);
        if (order.status != OrderStatus.CANCELLED) {
            order.status = OrderStatus.CANCELLED;
            seats.release(order);
        }
        return toDto(order);
    }

    /** QR code PNG (the ticket's random token) of one ticket of a paid order, by ticket number. */
    @Transactional
    public byte[] ticketQr(String code, String ticketNumber, OrderViewer viewer) {
        TicketOrder order = visible(code, viewer);
        if (order.status != OrderStatus.PAID) {
            throw ApiException.notFound("Ticket nicht gefunden.");
        }
        return tickets.findInOrder(order, ticketNumber)
            .map(t -> qr.png(TicketService.qrPayload(t)))
            .orElseThrow(() -> ApiException.notFound("Ticket nicht gefunden."));
    }

    /** GiroCode (EPC QR code) PNG of a confirmed, not yet cancelled order. */
    @Transactional
    public byte[] paymentQr(String code, OrderViewer viewer) {
        PaymentDto details = payment.details(visible(code, viewer));
        if (details == null) {
            throw ApiException.notFound("Für diese Reservierung gibt es noch keine Zahlungsdaten.");
        }
        return qr.png(details.epcQrPayload());
    }

    // ---- helpers -------------------------------------------------------------------------------

    public OrderDto toDto(TicketOrder o) {
        return toDto(o, tickets.issued(o));
    }

    private OrderDto toDto(TicketOrder o, List<Ticket> issued) {
        return new OrderDto(o.code, o.name, o.email, o.mode, o.qty, o.standingQty, o.seatedQty,
            o.seats.stream().map(SeatService::toDto).toList(), o.printed, o.printFee, o.amount, o.status,
            Timestamps.format(o.createdAt), o.paidAt == null ? null : Timestamps.format(o.paidAt), o.paymentMethod,
            payment.details(o), TicketService.toDtos(issued),
            o.status == OrderStatus.EMAIL || o.status == OrderStatus.PAYMENT ? Timestamps.format(payment.dueAt(o)) : null,
            o.standingUnitPrice, o.seatedQty > 0 ? o.seatedAmountOrZero() : null,
            o.seatLines.stream().map(l -> new SeatLineDto(l.hallIndex, l.hallName, l.qty, l.unitPrice)).toList(),
            o.cards(), o.studentTickets, o.studentUnitPrice, o.accessToken);
    }

    private TicketCategory lockCategory(TicketType type) {
        return categories.findByTypeForUpdate(type)
            .orElseThrow(() -> new IllegalStateException("Missing ticket category " + type));
    }

    private static BigDecimal times(BigDecimal price, int n) {
        return price == null || n <= 0 ? BigDecimal.ZERO : price.multiply(BigDecimal.valueOf(n));
    }

    private TicketOrder find(String code) {
        return orders.findByCode(code).orElseThrow(() -> ApiException.notFound("Buchung nicht gefunden."));
    }

    private TicketOrder lock(String code) {
        return orders.findByCodeForUpdate(code)
            .orElseThrow(() -> ApiException.notFound("Diese Reservierung wurde nicht gefunden."));
    }

    private TicketOrder visible(String code, OrderViewer viewer) {
        TicketOrder order = orders.findByCode(code).orElseThrow(OrderService::orderNotFound);
        requireView(order, viewer);
        return order;
    }

    /** 404 (not 403), so a guessed booking number does not even reveal that it exists. */
    private static void requireView(TicketOrder order, OrderViewer viewer) {
        if (!mayView(order, viewer)) {
            throw orderNotFound();
        }
    }

    /** Access token, the HTL account the order was placed with, or an admin. */
    static boolean mayView(TicketOrder order, OrderViewer viewer) {
        if (viewer == null) {
            return false;
        }
        if (viewer.admin()) {
            return true;
        }
        if (viewer.token() != null && order.accessToken != null && MessageDigest.isEqual(
                viewer.token().getBytes(StandardCharsets.UTF_8), order.accessToken.getBytes(StandardCharsets.UTF_8))) {
            return true;
        }
        if (viewer.guest().map(g -> g.email().equalsIgnoreCase(order.email)).orElse(false)) {
            return true;
        }
        return order.keycloakSubject != null && viewer.account().map(a -> order.keycloakSubject.equals(a.subject()))
            .orElse(false);
    }

    private static ApiException orderNotFound() {
        return ApiException.notFound("Diese Reservierung wurde nicht gefunden.");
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
