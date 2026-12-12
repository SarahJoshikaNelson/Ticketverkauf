package org.acme.ball;

import jakarta.annotation.PostConstruct;
import jakarta.enterprise.context.ApplicationScoped;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.acme.ball.api.ApiException;
import org.acme.ball.domain.BallConfig;
import org.acme.ball.domain.BookingMode;
import org.acme.ball.domain.DemoMail;
import org.acme.ball.domain.MailKind;
import org.acme.ball.domain.Order;
import org.acme.ball.domain.OrderStatus;
import org.acme.ball.domain.Seat;
import org.acme.ball.domain.TicketType;
import org.acme.ball.dto.CreateOrderRequest;
import org.acme.ball.dto.InventoryDto;
import org.acme.ball.dto.LoginRequest;
import org.acme.ball.dto.MailDto;
import org.acme.ball.dto.OrderDto;
import org.acme.ball.dto.UserDto;

/**
 * In-memory booking store. Every public method is {@code synchronized}, so availability checks and
 * the order insert are one atomic step: two requests cannot both take the last seat. Data resets on
 * restart. Replace with a database (and a pessimistic lock on the seat rows) for production.
 */
@ApplicationScoped
public class BallService {

    private static final ZoneId ZONE = ZoneId.of("Europe/Vienna");
    private static final Pattern SCHOOL_EMAIL =
        Pattern.compile("^[^@\\s]+@(?:[a-z0-9-]+\\.)*htl-leonding\\.ac\\.at$", Pattern.CASE_INSENSITIVE);
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+$");

    private final List<Order> orders = new ArrayList<>();
    private final List<DemoMail> mails = new ArrayList<>();
    private final Map<String, String> orderByIdempotencyKey = new HashMap<>();

    @PostConstruct
    void init() {
        reset();
    }

    public synchronized void reset() {
        orders.clear();
        mails.clear();
        orderByIdempotencyKey.clear();
        orders.addAll(seedOrders());
    }

    // ---- inventory ----------------------------------------------------------------------------

    public synchronized InventoryDto inventory() {
        return new InventoryDto(BallConfig.HALLS,
            new InventoryDto.Prices(BallConfig.PRICE_STANDING, BallConfig.PRICE_SEATED),
            BallConfig.STANDING_CAPACITY, BallConfig.TABLES_PER_HALL, BallConfig.SEATS_PER_TABLE,
            BallConfig.MAX_PER_ORDER, standingReserved(), List.copyOf(occupiedSeats()));
    }

    private int standingReserved() {
        return orders.stream().filter(o -> o.type == TicketType.STANDING && o.holdsInventory())
            .mapToInt(o -> o.qty).sum();
    }

    private Set<Seat> occupiedSeats() {
        Set<Seat> taken = new LinkedHashSet<>();
        orders.stream().filter(o -> o.type == TicketType.SEATED && o.holdsInventory())
            .forEach(o -> taken.addAll(o.seats));
        return taken;
    }

    // ---- public orders ------------------------------------------------------------------------

    public synchronized OrderDto createOrder(CreateOrderRequest req, String idempotencyKey) {
        if (idempotencyKey != null && orderByIdempotencyKey.containsKey(idempotencyKey)) {
            return OrderDto.of(find(orderByIdempotencyKey.get(idempotencyKey)));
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
        if (req.mode() == BookingMode.STUDENT && !hasConfirmedLogin(email)) {
            throw new ApiException(403, "LOGIN_REQUIRED", "Bitte melde dich zuerst mit deiner Schul-E-Mail an.");
        }

        List<Seat> seats = List.of();
        int qty;
        if (req.type() == TicketType.STANDING) {
            qty = req.qty();
            if (qty < 1 || qty > BallConfig.MAX_PER_ORDER) {
                throw ApiException.badRequest("INVALID_QUANTITY", "Pro Buchung sind 1 bis 6 Tickets möglich.");
            }
            if (qty > BallConfig.STANDING_CAPACITY - standingReserved()) {
                throw ApiException.conflict("STANDING_UNAVAILABLE",
                    "Für diese Auswahl sind zu wenige Stehplätze frei.");
            }
        } else {
            seats = req.seats() == null ? List.of() : List.copyOf(req.seats());
            qty = seats.size();
            if (qty < 1 || qty > BallConfig.MAX_PER_ORDER || new LinkedHashSet<>(seats).size() != qty
                || !seats.stream().allMatch(BallConfig::isValid)) {
                throw ApiException.badRequest("INVALID_SEATS", "Bitte wähle 1 bis 6 gültige Sitzplätze.");
            }
            Set<Seat> occupied = occupiedSeats();
            List<Seat> taken = seats.stream().filter(occupied::contains).toList();
            if (!taken.isEmpty()) {
                throw new ApiException(409, "SEAT_TAKEN",
                    "Ein Platz ist inzwischen belegt. Bitte prüfe deine Auswahl.", taken);
            }
        }

        String id;
        do {
            id = "BALL-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        } while (findOrNull(id) != null);
        Order order = new Order(id, name, email, req.mode(), req.type(), qty, seats,
            BallConfig.price(req.type()).multiply(BigDecimal.valueOf(qty)), OrderStatus.EMAIL,
            now(), false);
        orders.add(order);
        mails.add(new DemoMail(UUID.randomUUID().toString(), MailKind.VERIFY, email, null, id, now()));
        if (idempotencyKey != null) {
            orderByIdempotencyKey.put(idempotencyKey, id);
        }
        return OrderDto.of(order);
    }

    /** Public lookup. Sample (seed) bookings are only visible in the admin area. */
    public synchronized OrderDto publicOrder(String id) {
        Order o = findOrNull(id);
        if (o == null || o.seed) {
            throw ApiException.notFound("Diese Reservierung wurde nicht gefunden.");
        }
        return OrderDto.of(o);
    }

    public synchronized List<OrderDto> publicOrders(List<String> ids) {
        Set<String> wanted = Set.copyOf(ids);
        return orders.stream().filter(o -> !o.seed && wanted.contains(o.id)).map(OrderDto::of).toList();
    }

    /** Simulates the personal confirmation link from the verification e-mail. */
    public synchronized OrderDto verify(String id) {
        Order o = findOrNull(id);
        if (o == null || o.seed) {
            throw ApiException.notFound("Diese Reservierung wurde nicht gefunden.");
        }
        if (o.status != OrderStatus.EMAIL) {
            throw ApiException.conflict("ALREADY_PROCESSED", "Diese Reservierung wurde bereits bearbeitet.");
        }
        o.status = OrderStatus.PAYMENT;
        mails.add(new DemoMail(UUID.randomUUID().toString(), MailKind.PAYMENT, o.email, null, id, now()));
        return OrderDto.of(o);
    }

    // ---- admin ---------------------------------------------------------------------------------

    public synchronized List<OrderDto> allOrders() {
        return orders.stream().map(OrderDto::of).toList();
    }

    /** Records a bank transfer. Idempotent: marking an already paid order again changes nothing. */
    public synchronized OrderDto markPaid(String id) {
        Order o = find(id);
        if (o.status == OrderStatus.PAID) {
            return OrderDto.of(o);
        }
        if (o.status != OrderStatus.PAYMENT) {
            throw ApiException.conflict("NOT_PAYABLE",
                "Eine unbestätigte oder stornierte Reservierung kann nicht als bezahlt markiert werden.");
        }
        o.status = OrderStatus.PAID;
        return OrderDto.of(o);
    }

    /** Cancels an order and releases its seats/tickets. Idempotent. */
    public synchronized OrderDto cancel(String id) {
        Order o = find(id);
        o.status = OrderStatus.CANCELLED;
        return OrderDto.of(o);
    }

    // ---- demo login & inbox --------------------------------------------------------------------

    public synchronized MailDto requestLogin(LoginRequest req) {
        String name = req == null || req.name() == null ? "" : req.name().trim();
        String email = req == null || req.email() == null ? "" : req.email().trim().toLowerCase(Locale.ROOT);
        if (name.isEmpty() || name.length() > 100 || email.length() > 180 || !SCHOOL_EMAIL.matcher(email).matches()) {
            throw ApiException.badRequest("INVALID_SCHOOL_EMAIL",
                "Bitte gib deinen Namen und eine E-Mail der Demo-Schuldomain htl-leonding.ac.at an.");
        }
        DemoMail mail = new DemoMail(UUID.randomUUID().toString(), MailKind.LOGIN, email, name, null, now());
        mails.add(mail);
        return MailDto.of(mail);
    }

    public synchronized UserDto confirmLogin(String mailId) {
        DemoMail mail = mails.stream().filter(m -> m.id.equals(mailId) && m.kind == MailKind.LOGIN)
            .findFirst().orElseThrow(() -> ApiException.notFound("Anmeldelink nicht gefunden."));
        if (mail.used) {
            throw ApiException.conflict("LOGIN_USED", "Anmeldelink bereits verwendet.");
        }
        mail.used = true;
        return new UserDto(mail.name, mail.email);
    }

    /** Mails addressed by their own id (login links) or by the order they belong to. */
    public synchronized List<MailDto> mails(List<String> ids, List<String> orderIds) {
        Set<String> wantedIds = Set.copyOf(ids);
        Set<String> wantedOrders = Set.copyOf(orderIds);
        return mails.stream()
            .filter(m -> wantedIds.contains(m.id) || (m.orderId != null && wantedOrders.contains(m.orderId)))
            .map(MailDto::of).toList();
    }

    // ---- helpers -------------------------------------------------------------------------------

    private boolean hasConfirmedLogin(String email) {
        return mails.stream().anyMatch(m -> m.kind == MailKind.LOGIN && m.used && m.email.equals(email));
    }

    private Order find(String id) {
        Order o = findOrNull(id);
        if (o == null) {
            throw ApiException.notFound("Buchung nicht gefunden.");
        }
        return o;
    }

    private Order findOrNull(String id) {
        return orders.stream().filter(o -> o.id.equals(id)).findFirst().orElse(null);
    }

    private static String now() {
        return OffsetDateTime.now(ZONE).truncatedTo(ChronoUnit.SECONDS).toString();
    }

    /** The prototype's 18 sample bookings, reproduced exactly (ids, seats, statuses, dates). */
    static List<Order> seedOrders() {
        String[] names = {"Alex M.", "Lena S.", "Noah W.", "Mia H.", "Paul F.", "Emma K.", "Luca B.", "Anna R.",
            "Elias T.", "Sophie L.", "Ben D.", "Marie G.", "Theo P.", "Laura N.", "Felix A.", "Hannah C.",
            "Leo V.", "Clara Z."};
        List<Order> seeds = new ArrayList<>();
        for (int i = 0; i < names.length; i++) {
            TicketType type = i % 3 == 0 ? TicketType.SEATED : TicketType.STANDING;
            int qty = type == TicketType.SEATED ? 2 : (i % 4) + 1;
            List<Seat> seats = new ArrayList<>();
            if (type == TicketType.SEATED) {
                for (int seat = 1; seat <= 2; seat++) {
                    seats.add(new Seat(i / 6, 1 + (i % 6) / 3, seat));
                }
            }
            OrderStatus status = i < 11 ? OrderStatus.PAID : i < 16 ? OrderStatus.PAYMENT : OrderStatus.EMAIL;
            String created = String.format("2026-11-%02dT%02d:00:00+01:00", 20 + i / 3, 10 + i % 9);
            seeds.add(new Order(String.format("DEMO-%03d", i + 1), names[i], "beispiel" + (i + 1) + "@example.invalid",
                i % 2 == 1 ? BookingMode.GUEST : BookingMode.STUDENT, type, qty, seats,
                BallConfig.price(type).multiply(BigDecimal.valueOf(qty)), status, created, true));
        }
        return seeds;
    }
}
