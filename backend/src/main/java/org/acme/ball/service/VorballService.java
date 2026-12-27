package org.acme.ball.service;

import io.quarkus.logging.Log;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.security.SecureRandom;
import java.util.regex.Pattern;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.CreateVorballOrderRequest;
import org.acme.ball.dto.PaymentDto;
import org.acme.ball.dto.VorballAvailabilityDto;
import org.acme.ball.dto.VorballCategoryDto;
import org.acme.ball.dto.VorballOrderDto;
import org.acme.ball.dto.VorballStatsDto;
import org.acme.ball.entity.PaymentMethod;
import org.acme.ball.entity.VorballInvite;
import org.acme.ball.entity.VorballOrder;
import org.acme.ball.entity.VorballOrderStatus;
import org.acme.ball.repository.VorballInviteRepository;
import org.acme.ball.repository.VorballOrderRepository;

/**
 * Vorball am Empire: a shop of its own next to the Maturaball. Physical cards only (no digital ticket,
 * no QR code), handed out at HTL Leonding after payment. Two categories with strict stock limits:
 * Vorball-Ticket ({@code capacity-event}, default 1000) and Empire-Saison-Ticket ({@code capacity-season},
 * default 500). Placing an order row-locks the Vorball stock row first, so counting and inserting are one
 * atomic step and nothing is oversold. Prices are always computed here from {@code ball.vorball.*}.
 * Lifecycle: AWAITING_PAYMENT → PAID (→ picked up), or CANCELLED (frees the cards).
 */
@ApplicationScoped
public class VorballService {

    public static final String EVENT = "event";
    public static final String SEASON = "season";
    public static final String EVENT_NAME = "Vorball-Ticket";
    public static final String SEASON_NAME = "Empire-Saison-Ticket";

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final ZoneId VIENNA = ZoneId.of("Europe/Vienna");

    private final SecureRandom random = new SecureRandom();
    private final VorballOrderRepository orders;
    private final BallConfig.Vorball config;
    private final PaymentService payment;
    private final MailService mail;
    private final MailDeliveryService delivery;
    private final VorballInviteRepository invites;

    public VorballService(VorballOrderRepository orders, BallConfig config, PaymentService payment, MailService mail,
                          MailDeliveryService delivery, VorballInviteRepository invites) {
        this.orders = orders;
        this.invites = invites;
        this.config = config.vorball();
        this.payment = payment;
        this.mail = mail;
        this.delivery = delivery;
    }

    public BallConfig.Vorball config() {
        return config;
    }

    // ---- public ---------------------------------------------------------------------------------

    @Transactional
    public VorballAvailabilityDto availability() {
        long[] held = orders.heldQuantities();
        return new VorballAvailabilityDto(config.date().toString(), config.venue(), config.maxPerOrder(),
            payment.deadlineDays(), List.of(
                category(EVENT, EVENT_NAME, "Eintritt zum Vorball am " + dayMonth() + " im " + config.venue() + ".",
                    config.priceEvent(), config.capacityEvent(), held[0]),
                category(SEASON, SEASON_NAME, "Gültig für 1× Eintritt während der " + config.venue() + "-Saison.",
                    config.priceSeason(), config.capacitySeason(), held[1])));
    }

    private static VorballCategoryDto category(String type, String name, String description, BigDecimal price,
                                               int capacity, long held) {
        int reserved = (int) held;
        return new VorballCategoryDto(type, name, description, price, capacity, reserved, Math.max(0, capacity - reserved));
    }

    private record Placed(VorballOrderDto order, VorballOrder entity, MailTemplates.Content mail) {
    }

    /**
     * Places an order and e-mails the confirmation with the payment details. The order is committed
     * first (releasing the stock lock before the slow SMTP call); if the mail then fails, the order is
     * cancelled again (its cards are free) and the caller gets the mail error. A repeated
     * {@code Idempotency-Key} returns the original order.
     */
    public VorballOrderDto create(CreateVorballOrderRequest req, String idempotencyKey) {
        delivery.requireReady();
        Placed placed = QuarkusTransaction.requiringNew().call(() -> place(req, idempotencyKey, Instant.now()));
        if (placed.mail() == null) {
            return placed.order();
        }
        try {
            delivery.send(placed.order().email(), placed.mail());
        } catch (MailDeliveryException e) {
            QuarkusTransaction.requiringNew().run(() -> orders.findByCodeForUpdate(placed.order().id()).ifPresent(o -> {
                o.status = VorballOrderStatus.CANCELLED;
                o.cancelledAt = Instant.now();
                o.idempotencyKey = null;
                releaseInvite(o);
                Log.warnf("Vorball-Bestellung %s storniert: Bestätigungs-E-Mail nicht zustellbar", o.referenceCode);
            }));
            throw e;
        }
        return placed.order();
    }

    private Placed place(CreateVorballOrderRequest req, String idempotencyKey, Instant now) {
        if (idempotencyKey != null && idempotencyKey.length() > 100) {
            throw ApiException.badRequest("INVALID_IDEMPOTENCY_KEY", "Ungültiger Idempotency-Key.");
        }
        Optional<VorballOrder> existing = idempotencyKey == null ? Optional.empty()
            : orders.findByIdempotencyKey(idempotencyKey);
        if (existing.isPresent()) {
            return new Placed(toDto(existing.get()), existing.get(), null);
        }
        if (req == null) {
            throw ApiException.badRequest("INVALID_ORDER", "Bitte wähle deine Karten und gib deine Daten an.");
        }
        String first = req.firstName() == null ? "" : req.firstName().strip();
        String last = req.lastName() == null ? "" : req.lastName().strip();
        String email = req.email() == null ? "" : req.email().strip().toLowerCase(Locale.ROOT);
        if (first.isEmpty() || first.length() > 60) {
            throw ApiException.badRequest("INVALID_FIRST_NAME", "Bitte gib deinen Vornamen an.");
        }
        if (last.isEmpty() || last.length() > 60) {
            throw ApiException.badRequest("INVALID_LAST_NAME", "Bitte gib deinen Nachnamen an.");
        }
        if (email.length() > 180 || !EMAIL.matcher(email).matches()) {
            throw ApiException.badRequest("INVALID_EMAIL", "Bitte gib eine gültige E-Mail-Adresse an.");
        }
        if (!req.consent()) {
            throw ApiException.badRequest("CONSENT_REQUIRED", "Bitte bestätige die Datenschutzhinweise.");
        }
        int event = req.quantityEvent();
        int season = req.quantitySeason();
        int max = config.maxPerOrder();
        String gratis = req.gratisToken() == null ? "" : req.gratisToken().strip();
        if (!gratis.isEmpty() && (event != 1 || season != 0)) {
            throw ApiException.badRequest("VORBALL_GRATIS_ONE_CARD",
                "Mit dem Gratis-Link gibt es genau 1 " + EVENT_NAME + ".");
        }
        if (event < 0 || season < 0 || event + season < 1 || event + season > max) {
            throw ApiException.badRequest("INVALID_QUANTITY",
                "Pro Bestellung sind 1 bis %d Karten möglich (beide Arten zusammen).".formatted(max));
        }

        orders.lockStock();
        // A concurrent retry may have committed while we waited for the lock.
        if (idempotencyKey != null) {
            existing = orders.findByIdempotencyKey(idempotencyKey);
            if (existing.isPresent()) {
                return new Placed(toDto(existing.get()), existing.get(), null);
            }
        }
        long[] held = orders.heldQuantities();
        long eventLeft = config.capacityEvent() - held[0];
        long seasonLeft = config.capacitySeason() - held[1];
        List<String> missing = new ArrayList<>();
        if (event > eventLeft) {
            missing.add(left(EVENT_NAME, eventLeft));
        }
        if (season > seasonLeft) {
            missing.add(left(SEASON_NAME, seasonLeft));
        }
        if (!missing.isEmpty()) {
            throw ApiException.conflict("VORBALL_SOLD_OUT",
                "Für diese Auswahl sind nicht mehr genug Karten da: " + String.join(", ", missing) + ".");
        }
        // Gratis link: row-locked after the stock row, so two parallel orders cannot both use it.
        VorballInvite invite = null;
        if (!gratis.isEmpty()) {
            invite = invites.findByTokenForUpdate(gratis).orElseThrow(() -> new ApiException(403,
                "VORBALL_GRATIS_INVALID", "Dieser Gratis-Link ist ungültig. Bitte verwende den Link aus deiner E-Mail."));
            if (invite.used) {
                throw ApiException.conflict("VORBALL_GRATIS_USED",
                    "Dieser Gratis-Link wurde bereits verwendet und gilt nur für eine Karte.");
            }
            email = invite.email;
        }

        VorballOrder order = new VorballOrder();
        order.referenceCode = newCode();
        order.firstName = first;
        order.lastName = last;
        order.email = email;
        order.quantityEvent = event;
        order.quantitySeason = season;
        // Always computed here from the configured prices, never taken from the client.
        order.unitPriceEvent = config.priceEvent();
        order.unitPriceSeason = config.priceSeason();
        order.totalAmount = config.priceEvent().multiply(BigDecimal.valueOf(event))
            .add(config.priceSeason().multiply(BigDecimal.valueOf(season)));
        order.status = VorballOrderStatus.AWAITING_PAYMENT;
        order.createdAt = now;
        order.idempotencyKey = idempotencyKey;
        if (invite != null) {
            // Free card: nothing to pay, ready for pickup at once.
            order.unitPriceEvent = BigDecimal.ZERO.setScale(2);
            order.totalAmount = BigDecimal.ZERO.setScale(2);
            order.status = VorballOrderStatus.PAID;
            order.paidAt = now;
            order.paymentMethod = PaymentMethod.FREE;
        }
        orders.persist(order);
        if (invite != null) {
            invite.used = true;
            invite.usedAt = now;
            invite.orderCode = order.referenceCode;
            return new Placed(toDto(order), order, mail.prepareVorballFree(order));
        }
        return new Placed(toDto(order), order, mail.prepareVorballConfirmation(order));
    }

    private static String left(String name, long left) {
        return left <= 0 ? name + " ausverkauft" : name + " nur noch " + left;
    }

    // ---- admin ------------------------------------------------------------------------------------

    @Transactional
    public List<VorballOrderDto> orders(String query, String status) {
        return orders.search(query, parseStatus(status)).stream().map(this::toDto).toList();
    }

    /** Records the payment ({@code transfer} or {@code cash}) and e-mails "Karte abholbereit". */
    @Transactional
    public VorballOrderDto markPaid(String code, PaymentMethod method) {
        VorballOrder order = locked(code);
        if (order.status == VorballOrderStatus.CANCELLED) {
            throw ApiException.conflict("ORDER_CANCELLED", "Diese Vorball-Bestellung ist storniert.");
        }
        if (order.status == VorballOrderStatus.PAID) {
            throw ApiException.conflict("ALREADY_PROCESSED", "Diese Vorball-Bestellung ist bereits bezahlt.");
        }
        order.status = VorballOrderStatus.PAID;
        order.paidAt = Instant.now();
        order.paymentMethod = method;
        mail.sendVorballPaid(order); // a failed mail rolls the payment back
        return toDto(order);
    }

    /** The physical cards were handed out at HTL ({@code pickedUp = false} undoes a mis-click). Paid orders only. */
    @Transactional
    public VorballOrderDto pickup(String code, boolean pickedUp) {
        VorballOrder order = locked(code);
        if (order.status != VorballOrderStatus.PAID) {
            throw ApiException.conflict("NOT_PAID", "Karten werden erst nach Zahlungseingang ausgegeben.");
        }
        order.pickedUp = pickedUp;
        order.pickedUpAt = pickedUp ? Instant.now() : null;
        return toDto(order);
    }

    /** Cancels the order; its cards are free again. Not after the cards were handed out. */
    @Transactional
    public VorballOrderDto cancel(String code) {
        VorballOrder order = locked(code);
        if (order.status == VorballOrderStatus.CANCELLED) {
            throw ApiException.conflict("ALREADY_PROCESSED", "Diese Vorball-Bestellung ist bereits storniert.");
        }
        if (order.pickedUp) {
            throw ApiException.conflict("ALREADY_PICKED_UP",
                "Die Karten wurden schon abgeholt. Bitte zuerst „Abgeholt“ zurücknehmen.");
        }
        order.status = VorballOrderStatus.CANCELLED;
        order.cancelledAt = Instant.now();
        releaseInvite(order);
        return toDto(order);
    }

    /** A cancelled free order gives its gratis link back, so it can be used again. */
    private void releaseInvite(VorballOrder order) {
        if (order.paymentMethod != PaymentMethod.FREE) {
            return;
        }
        invites.findByOrderCode(order.referenceCode).ifPresent(i -> {
            i.used = false;
            i.usedAt = null;
            i.orderCode = null;
        });
    }

    /** Cancels orders not paid within the payment deadline; returns their codes. */
    @Transactional
    public List<String> cancelOverdue(Instant now) {
        List<String> cancelled = new ArrayList<>();
        for (VorballOrder o : orders.awaitingPayment()) {
            if (now.isAfter(payment.dueAt(o.createdAt))) {
                o.status = VorballOrderStatus.CANCELLED;
                o.cancelledAt = now;
                cancelled.add(o.referenceCode);
            }
        }
        if (!cancelled.isEmpty()) {
            Log.infof("Vorball: %d unbezahlte Bestellungen nach Ablauf der Zahlungsfrist storniert", cancelled.size());
        }
        return cancelled;
    }

    @Transactional
    public VorballStatsDto stats() {
        List<VorballOrder> all = orders.listAll();
        BigDecimal paidRevenue = BigDecimal.ZERO;
        BigDecimal pendingRevenue = BigDecimal.ZERO;
        int paid = 0, awaiting = 0, cancelled = 0, pickedUpOrders = 0, cardsPickedUp = 0, cardsToHandOut = 0;
        int freeCards = 0;
        int[] eventCounts = new int[2];
        int[] seasonCounts = new int[2];
        BigDecimal[] eventRevenue = {BigDecimal.ZERO, BigDecimal.ZERO};
        BigDecimal[] seasonRevenue = {BigDecimal.ZERO, BigDecimal.ZERO};
        for (VorballOrder o : all) {
            int i;
            switch (o.status) {
                case PAID -> {
                    i = 0;
                    paid++;
                    paidRevenue = paidRevenue.add(o.totalAmount);
                    if (o.paymentMethod == PaymentMethod.FREE) {
                        freeCards += o.quantity();
                    }
                    if (o.pickedUp) {
                        pickedUpOrders++;
                        cardsPickedUp += o.quantity();
                    } else {
                        cardsToHandOut += o.quantity();
                    }
                }
                case AWAITING_PAYMENT -> {
                    i = 1;
                    awaiting++;
                    pendingRevenue = pendingRevenue.add(o.totalAmount);
                }
                default -> {
                    cancelled++;
                    continue;
                }
            }
            eventCounts[i] += o.quantityEvent;
            seasonCounts[i] += o.quantitySeason;
            eventRevenue[i] = eventRevenue[i].add(o.unitPriceEvent.multiply(BigDecimal.valueOf(o.quantityEvent)));
            seasonRevenue[i] = seasonRevenue[i].add(o.unitPriceSeason.multiply(BigDecimal.valueOf(o.quantitySeason)));
        }
        return new VorballStatsDto(money(paidRevenue), money(pendingRevenue), paid, awaiting, cancelled, pickedUpOrders,
            cardsPickedUp, cardsToHandOut, List.of(
                new VorballStatsDto.Category(EVENT, EVENT_NAME, config.priceEvent(), config.capacityEvent(),
                    eventCounts[0], eventCounts[1], Math.max(0, config.capacityEvent() - eventCounts[0] - eventCounts[1]),
                    money(eventRevenue[0]), money(eventRevenue[1])),
                new VorballStatsDto.Category(SEASON, SEASON_NAME, config.priceSeason(), config.capacitySeason(),
                    seasonCounts[0], seasonCounts[1],
                    Math.max(0, config.capacitySeason() - seasonCounts[0] - seasonCounts[1]),
                    money(seasonRevenue[0]), money(seasonRevenue[1]))), freeCards);
    }

    // ---- helpers ----------------------------------------------------------------------------------

    /** Verwendungszweck: full name and reference code. */
    public static String purpose(VorballOrder order) {
        return order.fullName() + " " + order.referenceCode;
    }

    public PaymentDto paymentDetails(VorballOrder order) {
        return payment.details(order.totalAmount, order.referenceCode, purpose(order));
    }

    public Instant dueAt(VorballOrder order) {
        return payment.dueAt(order.createdAt);
    }

    /** {@code 27.02.} */
    public String dayMonth() {
        return "%02d.%02d.".formatted(config.date().getDayOfMonth(), config.date().getMonthValue());
    }

    private VorballOrder locked(String code) {
        String c = code == null ? "" : code.strip().toUpperCase(Locale.ROOT);
        return orders.findByCodeForUpdate(c)
            .orElseThrow(() -> ApiException.notFound("Vorball-Bestellung nicht gefunden."));
    }

    private static VorballOrderStatus parseStatus(String status) {
        if (status == null || status.isBlank() || status.equalsIgnoreCase("all")) {
            return null;
        }
        for (VorballOrderStatus s : VorballOrderStatus.values()) {
            if (s.name().equalsIgnoreCase(status.strip())) {
                return s;
            }
        }
        throw ApiException.badRequest("INVALID_STATUS", "Status muss awaiting_payment, paid oder cancelled sein.");
    }

    private String newCode() {
        String code;
        do {
            StringBuilder b = new StringBuilder(config.referencePrefix()).append('-');
            for (int i = 0; i < 6; i++) {
                b.append(CODE_CHARS.charAt(random.nextInt(CODE_CHARS.length())));
            }
            code = b.toString();
        } while (orders.existsByCode(code));
        return code;
    }

    private static BigDecimal money(BigDecimal v) {
        return v.setScale(2, java.math.RoundingMode.HALF_UP);
    }

    public VorballOrderDto toDto(VorballOrder o) {
        boolean open = o.status == VorballOrderStatus.AWAITING_PAYMENT;
        return new VorballOrderDto(o.referenceCode, o.firstName, o.lastName, o.email, o.quantityEvent, o.quantitySeason,
            o.unitPriceEvent, o.unitPriceSeason, money(o.totalAmount), o.status, o.pickedUp, Timestamps.format(o.createdAt),
            o.paidAt == null ? null : Timestamps.format(o.paidAt), o.paymentMethod,
            o.pickedUpAt == null ? null : Timestamps.format(o.pickedUpAt),
            open ? Timestamps.format(dueAt(o)) : null,
            o.status == VorballOrderStatus.CANCELLED || o.paymentMethod == PaymentMethod.FREE ? null : paymentDetails(o));
    }
}
