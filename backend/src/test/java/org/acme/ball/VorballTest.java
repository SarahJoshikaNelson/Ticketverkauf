package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.comparesEqualTo;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.hamcrest.Matchers.startsWith;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.mailer.Mail;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.config.JsonConfig;
import io.restassured.path.json.config.JsonPathConfig;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.acme.ball.entity.VorballOrder;
import org.acme.ball.entity.VorballOrderStatus;
import org.acme.ball.repository.VorballOrderRepository;
import org.acme.ball.service.VorballService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Vorball am Empire: separate stock (1000 event / 500 season), server prices, paid and pickup. */
@QuarkusTest
class VorballTest {

    @Inject
    MockMailbox mailbox;

    @Inject
    VorballOrderRepository repository;

    @Inject
    VorballService service;

    private static final Pattern CONFIRM_LINK =
        Pattern.compile("#vorball\\?confirm=(VORBALL-[A-Z0-9-]+)&t=([0-9a-f-]{36})");

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        // Amounts as BigDecimal, independent of which test configured RestAssured first.
        RestAssured.config = RestAssured.config().jsonConfig(
            JsonConfig.jsonConfig().numberReturnType(JsonPathConfig.NumberReturnType.BIG_DECIMAL));
        given().post("/api/test/reset").then().statusCode(204);
        mailbox.clear();
    }

    private static org.hamcrest.Matcher<BigDecimal> money(String value) {
        return comparesEqualTo(new BigDecimal(value));
    }

    private static String admin() {
        return "Bearer " + AdminAuth.adminToken();
    }

    private static Map<String, Object> body(String email, int event, int season) {
        return new HashMap<>(Map.of("firstName", "Vera", "lastName", "Vorball", "email", email,
            "quantityEvent", event, "quantitySeason", season, "consent", true));
    }

    private static ValidatableResponse order(Map<String, Object> body) {
        return given().contentType(ContentType.JSON).body(body).post("/api/vorball/orders").then();
    }

    /** The confirmation link of the last mail to {@code email}: {@code [reference, token]}. */
    private String[] confirmLink(String email) {
        Matcher m = CONFIRM_LINK.matcher(mailbox.getMailsSentTo(email).getLast().getText());
        assertTrue(m.find(), "confirmation link in the mail");
        return new String[] {m.group(1), m.group(2)};
    }

    private static ValidatableResponse verify(String id, String token) {
        return given().queryParam("t", token).post("/api/vorball/orders/" + id + "/verify").then();
    }

    /** Places an order and clicks the link in the confirmation mail; returns the confirmed order. */
    private ValidatableResponse confirmedOrder(Map<String, Object> body) {
        String id = order(body).statusCode(201).extract().path("id");
        String[] link = confirmLink((String) body.get("email"));
        assertEquals(id, link[0]);
        return verify(id, link[1]).statusCode(200).body("status", equalTo("awaiting_payment"));
    }

    /** Fills stock directly (an order that is already in the database), to test the limits quickly. */
    private void existingOrder(int event, int season) {
        QuarkusTransaction.requiringNew().run(() -> {
            VorballOrder o = new VorballOrder();
            o.referenceCode = "VORBALL-2026-BULK" + event + "X" + season;
            o.firstName = "Bulk";
            o.lastName = "Order";
            o.email = "bulk@example.invalid";
            o.quantityEvent = event;
            o.quantitySeason = season;
            o.unitPriceEvent = new BigDecimal("8.00");
            o.unitPriceSeason = new BigDecimal("10.00");
            o.totalAmount = new BigDecimal("8.00").multiply(BigDecimal.valueOf(event))
                .add(new BigDecimal("10.00").multiply(BigDecimal.valueOf(season)));
            o.status = VorballOrderStatus.AWAITING_PAYMENT;
            o.createdAt = Instant.now();
            repository.persist(o);
        });
    }

    private ValidatableResponse availability() {
        return given().get("/api/vorball/availability").then().statusCode(200);
    }

    @Test
    void availabilityShowsBothCategoriesWithTheirOwnStockAndPrices() {
        availability()
            .body("date", equalTo("2027-02-27")).body("venue", equalTo("Empire"))
            .body("categories", hasSize(2))
            .body("categories[0].type", equalTo("event")).body("categories[0].price", money("8.0"))
            .body("categories[0].capacity", equalTo(1000)).body("categories[0].remaining", equalTo(1000))
            .body("categories[1].type", equalTo("season")).body("categories[1].price", money("10.0"))
            .body("categories[1].capacity", equalTo(500)).body("categories[1].remaining", equalTo(500));
    }

    @Test
    void pricesAreComputedOnTheServerAndTheMailExplainsVorballPaymentAndPickup() throws Exception {
        Map<String, Object> b = body("Vera@Example.invalid", 2, 1);
        // Whatever the client claims about prices is ignored.
        b.put("totalAmount", 0.01);
        b.put("unitPriceEvent", 0);
        b.put("unitPriceSeason", 0);
        String id = order(b).statusCode(201)
            .body("id", matchesPattern("VORBALL-2026-[A-Z2-9]{6}"))
            .body("status", equalTo("awaiting_email"))
            .body("email", equalTo("vera@example.invalid"))
            .body("unitPriceEvent", money("8.0")).body("unitPriceSeason", money("10.0"))
            .body("totalAmount", money("26.0"))
            .body("pickedUp", equalTo(false))
            .body("confirmBy", notNullValue())
            // Payment details only after the e-mail confirmation; the link's secret is never in a response.
            .body("paymentDueAt", nullValue()).body("payment", nullValue()).body("accessToken", nullValue())
            .extract().path("id");

        // The unconfirmed order already holds its cards.
        availability().body("categories[0].reserved", equalTo(2)).body("categories[0].remaining", equalTo(998))
            .body("categories[1].reserved", equalTo(1)).body("categories[1].remaining", equalTo(499));

        Mail verifyMail = mailbox.getMailsSentTo("vera@example.invalid").getFirst();
        assertTrue(verifyMail.getSubject().startsWith("Bitte bestätige deine Vorball-Reservierung"));
        assertTrue(verifyMail.getText().contains("nicht der Maturaball"));
        assertTrue(!verifyMail.getText().contains("IBAN"), "no payment details before the confirmation");

        verify(id, confirmLink("vera@example.invalid")[1]).statusCode(200)
            .body("status", equalTo("awaiting_payment"))
            .body("confirmBy", nullValue())
            .body("paymentDueAt", notNullValue())
            .body("payment.amount", money("26.0"))
            .body("payment.purpose", matchesPattern("Vera Vorball VORBALL-2026-[A-Z2-9]{6}"));

        Mail mail = mailbox.getMailsSentTo("vera@example.invalid").getLast();
        assertTrue(mail.getSubject().startsWith("Deine Vorball-Reservierung"));
        assertTrue(mail.getText().contains("Vorball am 27.02. im Empire"));
        assertTrue(mail.getText().contains("nicht der Maturaball"));
        assertTrue(mail.getText().contains("Kein digitales Ticket / kein QR-Code"));
        assertTrue(mail.getText().contains("an der HTL Leonding ab"));
        assertTrue(mail.getText().contains("Verwendungszweck"));
    }

    @Test
    void invalidQuantitiesAreRejected() {
        order(body("a@example.invalid", 0, 0)).statusCode(400).body("code", equalTo("INVALID_QUANTITY"));
        order(body("a@example.invalid", 8, 3)).statusCode(400).body("code", equalTo("INVALID_QUANTITY"));
        order(body("a@example.invalid", -1, 2)).statusCode(400).body("code", equalTo("INVALID_QUANTITY"));
        Map<String, Object> noConsent = body("a@example.invalid", 1, 0);
        noConsent.put("consent", false);
        order(noConsent).statusCode(400).body("code", equalTo("CONSENT_REQUIRED"));
    }

    @Test
    void eventAndSeasonStockAreTrackedSeparatelyAndNeverOversold() {
        existingOrder(997, 0);
        availability().body("categories[0].remaining", equalTo(3)).body("categories[1].remaining", equalTo(500));

        order(body("zu-viel@example.invalid", 4, 0)).statusCode(409).body("code", equalTo("VORBALL_SOLD_OUT"));
        order(body("passt@example.invalid", 3, 0)).statusCode(201);
        order(body("weg@example.invalid", 1, 0)).statusCode(409).body("code", equalTo("VORBALL_SOLD_OUT"));
        // The season stock is untouched by the sold-out event tickets; a mixed order is rejected as a whole.
        order(body("mixed@example.invalid", 1, 1)).statusCode(409);
        order(body("saison@example.invalid", 0, 2)).statusCode(201);
        availability().body("categories[0].remaining", equalTo(0)).body("categories[1].remaining", equalTo(498));

        existingOrder(0, 498);
        order(body("saison2@example.invalid", 0, 1)).statusCode(409).body("code", equalTo("VORBALL_SOLD_OUT"));
        // Main ball stock is not affected at all.
        given().get("/api/inventory").then().statusCode(200);
    }

    @Test
    void parallelOrdersForTheLastCardsDoNotOversell() throws Exception {
        existingOrder(0, 495);
        int n = 10;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            Map<String, Object> b = body("p" + i + "@example.invalid", 0, 1);
            results.add(pool.submit(() -> {
                start.await();
                return order(b).extract().statusCode();
            }));
        }
        start.countDown();
        int created = 0;
        for (Future<Integer> r : results) {
            int status = r.get();
            assertTrue(status == 201 || status == 409 || status == 503, "status " + status);
            created += status == 201 ? 1 : 0;
        }
        pool.shutdown();
        assertEquals(5, created);
        availability().body("categories[1].remaining", equalTo(0)).body("categories[1].reserved", equalTo(500));
    }

    @Test
    void cancellingFreesTheStock() {
        existingOrder(1000, 0);
        order(body("x@example.invalid", 1, 0)).statusCode(409);
        given().header("Authorization", admin()).post("/api/admin/vorball/orders/VORBALL-2026-BULK1000X0/cancel")
            .then().statusCode(200).body("status", equalTo("cancelled")).body("payment", nullValue());
        availability().body("categories[0].remaining", equalTo(1000));
        order(body("x@example.invalid", 1, 0)).statusCode(201);
    }

    @Test
    void vorballIsPaidByBankTransferOnly() {
        String id = confirmedOrder(body("v@example.invalid", 1, 0))
            .body("payment.purpose", startsWith("Vera Vorball VORBALL-")).extract().path("id");
        String path = "/api/admin/vorball/orders/" + id + "/paid";
        for (String method : new String[] {"cash", "committee", "free"}) {
            given().header("Authorization", admin()).post(path + "?method=" + method)
                .then().statusCode(400).body("code", equalTo("INVALID_PAYMENT_METHOD"));
        }
        given().header("Authorization", admin()).post(path + "?method=transfer").then().statusCode(200)
            .body("status", equalTo("paid")).body("paymentMethod", equalTo("transfer"));
        // The gratis links for the Maturanten are gone.
        given().header("Authorization", admin()).get("/api/admin/vorball/invites").then().statusCode(404);
        given().get("/api/vorball/gratis/validate?token=x").then().statusCode(404);
    }

    @Test
    void paidAndPickedUpTransitions() {
        String id = order(body("abholer@example.invalid", 1, 2)).statusCode(201).extract().path("id");
        String path = "/api/admin/vorball/orders/" + id;

        // Only orders with a confirmed e-mail address can be paid.
        given().header("Authorization", admin()).post(path + "/paid").then().statusCode(409)
            .body("code", equalTo("EMAIL_NOT_CONFIRMED"));
        verify(id, confirmLink("abholer@example.invalid")[1]).statusCode(200);

        // Cards are only handed out after payment.
        given().header("Authorization", admin()).post(path + "/pickup").then().statusCode(409)
            .body("code", equalTo("NOT_PAID"));

        given().header("Authorization", admin()).post(path + "/paid").then().statusCode(200)
            .body("status", equalTo("paid")).body("paidAt", notNullValue()).body("paymentMethod", equalTo("transfer"))
            .body("paymentDueAt", nullValue()).body("pickedUp", equalTo(false));
        Mail paid = mailbox.getMailsSentTo("abholer@example.invalid").getLast();
        assertTrue(paid.getSubject().startsWith("Zahlung erhalten – Karte abholbereit an der HTL"));
        assertTrue(paid.getText().contains("Kein digitales Ticket / kein QR-Code"));
        given().header("Authorization", admin()).post(path + "/paid").then().statusCode(409)
            .body("code", equalTo("ALREADY_PROCESSED"));

        given().header("Authorization", admin()).post(path + "/pickup").then().statusCode(200)
            .body("pickedUp", equalTo(true)).body("pickedUpAt", notNullValue());
        given().header("Authorization", admin()).post(path + "/cancel").then().statusCode(409)
            .body("code", equalTo("ALREADY_PICKED_UP"));

        given().header("Authorization", admin()).get("/api/admin/vorball/stats").then().statusCode(200)
            .body("paidRevenue", money("28.0")).body("pendingRevenue", money("0.0"))
            .body("ordersPaid", equalTo(1)).body("ordersPickedUp", equalTo(1)).body("cardsPickedUp", equalTo(3))
            .body("cardsToHandOut", equalTo(0))
            .body("categories[0].paid", equalTo(1)).body("categories[0].remaining", equalTo(999))
            .body("categories[1].paid", equalTo(2)).body("categories[1].remaining", equalTo(498))
            .body("categories[1].paidRevenue", money("20.0"));

        // A mis-click can be taken back.
        given().header("Authorization", admin()).post(path + "/pickup?pickedUp=false").then().statusCode(200)
            .body("pickedUp", equalTo(false)).body("pickedUpAt", nullValue());
    }

    @Test
    void adminListIsSearchableAndAdminOnly() {
        order(body("anna@example.invalid", 1, 0)).statusCode(201);
        Map<String, Object> ben = body("ben@example.invalid", 0, 1);
        ben.put("firstName", "Ben");
        ben.put("lastName", "Bauer");
        String benId = order(ben).statusCode(201).extract().path("id");

        given().get("/api/admin/vorball/orders").then().statusCode(401);
        given().get("/api/admin/vorball/stats").then().statusCode(401);
        given().post("/api/admin/vorball/orders/" + benId + "/paid").then().statusCode(401);
        given().header("Authorization", "Bearer " + AdminAuth.token("schueler")).get("/api/admin/vorball/orders")
            .then().statusCode(403);

        given().header("Authorization", admin()).get("/api/admin/vorball/orders").then().body("", hasSize(2));
        given().header("Authorization", admin()).get("/api/admin/vorball/orders?q=ben bauer").then()
            .body("", hasSize(1)).body("[0].id", equalTo(benId));
        given().header("Authorization", admin()).get("/api/admin/vorball/orders?q=ANNA@").then().body("", hasSize(1));
        given().header("Authorization", admin()).get("/api/admin/vorball/orders?q=" + benId.toLowerCase()).then()
            .body("", hasSize(1));
        // The Verwendungszweck as it appears on the bank statement.
        given().header("Authorization", admin()).get("/api/admin/vorball/orders?q=Ben Bauer " + benId).then()
            .body("", hasSize(1)).body("[0].id", equalTo(benId));
        given().header("Authorization", admin()).get("/api/admin/vorball/orders?status=paid").then().body("", hasSize(0));
        // The Maturaball's admin list and stats stay untouched.
        given().header("Authorization", admin()).get("/api/admin/orders").then().body("", hasSize(0));
    }

    @Test
    void repeatedIdempotencyKeyReturnsTheSameOrder() {
        Map<String, Object> b = body("idem@example.invalid", 1, 0);
        String first = given().header("Idempotency-Key", "vb-key-1").contentType(ContentType.JSON).body(b)
            .post("/api/vorball/orders").then().statusCode(201).extract().path("id");
        given().header("Idempotency-Key", "vb-key-1").contentType(ContentType.JSON).body(b)
            .post("/api/vorball/orders").then().statusCode(201).body("id", equalTo(first));
        availability().body("categories[0].reserved", equalTo(1));
    }

    @Test
    void theConfirmationLinkWorksOnlyWithItsTokenAndSendsThePaymentMailOnce() {
        String id = order(body("klick@example.invalid", 1, 0)).statusCode(201).extract().path("id");
        String token = confirmLink("klick@example.invalid")[1];

        // A guessed reference code or a wrong token reveals nothing.
        verify(id, "00000000-0000-0000-0000-000000000000").statusCode(404);
        verify(id, null).statusCode(404);
        verify("VORBALL-2026-NOPE99", token).statusCode(404);

        verify(id, token).statusCode(200).body("status", equalTo("awaiting_payment"));
        // A second click (or reload) shows the same order and sends no second payment mail.
        verify(id, token).statusCode(200).body("status", equalTo("awaiting_payment"));
        List<Mail> mails = mailbox.getMailsSentTo("klick@example.invalid");
        assertEquals(2, mails.size());
        assertTrue(mails.get(1).getText().contains("Verwendungszweck"));

        given().header("Authorization", admin()).get("/api/admin/vorball/stats").then()
            .body("ordersAwaitingPayment", equalTo(1)).body("ordersAwaitingEmail", equalTo(0))
            .body("pendingRevenue", money("8.0"));
    }

    @Test
    void unconfirmedOrdersHoldTheirCardsOnlyUntilTheConfirmationDeadline() {
        String id = order(body("spaet@example.invalid", 3, 1)).statusCode(201).extract().path("id");
        String token = confirmLink("spaet@example.invalid")[1];
        given().header("Authorization", admin()).get("/api/admin/vorball/stats").then()
            .body("ordersAwaitingEmail", equalTo(1)).body("pendingRevenue", money("0.0"))
            .body("categories[0].unconfirmed", equalTo(3)).body("categories[0].remaining", equalTo(997))
            .body("categories[1].unconfirmed", equalTo(1)).body("categories[1].remaining", equalTo(499));
        given().header("Authorization", admin()).get("/api/admin/vorball/orders?status=awaiting_email").then()
            .body("", hasSize(1)).body("[0].id", equalTo(id));

        // Still within the 60 minutes: nothing happens.
        assertEquals(List.of(), service.cancelOverdue(Instant.now().plusSeconds(59 * 60)));
        assertEquals(List.of(id), service.cancelOverdue(Instant.now().plusSeconds(61 * 60)));
        availability().body("categories[0].remaining", equalTo(1000)).body("categories[1].remaining", equalTo(500));

        // The link of a cancelled order explains what happened.
        verify(id, token).statusCode(409).body("code", equalTo("ORDER_CANCELLED"));
    }
}
