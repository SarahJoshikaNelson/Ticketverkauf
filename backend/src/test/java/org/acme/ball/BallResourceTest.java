package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.comparesEqualTo;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.mailer.Mail;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.config.JsonConfig;
import io.restassured.http.ContentType;
import io.restassured.path.json.config.JsonPathConfig;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.acme.ball.service.SeatService;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Booking, payment and e-mail flow against an empty database (no sample bookings). */
@QuarkusTest
class BallResourceTest {

    @Inject
    SeatService seatService;

    @Inject
    MockMailbox mailbox;

    @BeforeAll
    static void parseDecimalsExactly() {
        RestAssured.config = RestAssured.config()
            .jsonConfig(JsonConfig.jsonConfig().numberReturnType(JsonPathConfig.NumberReturnType.BIG_DECIMAL));
    }

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        mailbox.clear();
        AdminAuth.authenticate();
    }

    /** Mails are sent after the commit and asynchronously, so wait briefly for them. */
    private List<Mail> mailsTo(String address, int expected) throws InterruptedException {
        for (int i = 0; i < 50 && mailbox.getMailsSentTo(address).size() < expected; i++) {
            Thread.sleep(50);
        }
        return mailbox.getMailsSentTo(address);
    }

    private static ValidatableResponse order(Map<String, Object> body) {
        return given().contentType(ContentType.JSON).body(body).post("/api/orders").then();
    }

    private static Map<String, Object> standing(int qty, String email) {
        return Map.of("name", "Testgast", "email", email, "mode", "guest", "type", "standing", "qty", qty,
            "tables", List.of(), "consent", true);
    }

    private static Map<String, Object> seated(List<Map<String, Integer>> tables, String email) {
        return Map.of("name", "Sitzgast", "email", email, "mode", "guest", "standingQty", 1,
            "tables", tables, "consent", true);
    }

    /** {@code qty} seats at a table; the server assigns the seats. */
    private static Map<String, Integer> table(int hall, int table, int qty) {
        return Map.of("hall", hall, "table", table, "qty", qty);
    }

    private static org.hamcrest.Matcher<BigDecimal> euros(double value) {
        return comparesEqualTo(BigDecimal.valueOf(value));
    }

    private static int standingReserved() {
        return given().get("/api/inventory").path("standingReserved");
    }

    private static int occupiedSeats() {
        return given().get("/api/inventory").<List<?>>path("occupiedSeats").size();
    }

    /** Places and confirms an order, so it waits for payment. */
    private static String confirmed(Map<String, Object> body) {
        String id = order(body).statusCode(201).extract().path("id");
        given().post("/api/orders/" + id + "/verify").then().statusCode(200);
        return id;
    }

    @Test
    void startsWithoutBookings() {
        given().get("/api/admin/orders").then().statusCode(200).body("$", hasSize(0));
        given().get("/api/inventory").then()
            .body("standingReserved", equalTo(0))
            .body("standingCapacity", equalTo(2000))
            .body("occupiedSeats", hasSize(0))
            .body("halls", equalTo(List.of("Bildersaal", "Parksaal", "Festsaalgalerie", "Roter Saal", "Bildersaalgalerie")))
            .body("tables", hasSize(82))
            .body("tables[0].number", equalTo(1))
            .body("tables[0].label", equalTo("Lehrertisch"))
            .body("tables[0].sellable", equalTo(false))
            .body("tables[0].right", equalTo(15))
            .body("maxPerOrder", equalTo(10))
            .body("maxSeatsPerOrder", equalTo(10))
            .body("prices.standing", euros(28))
            .body("prices.standingStudent", euros(26))
            .body("prices.evening", euros(32))
            // Seat surcharge per hall (same order as "halls"), on top of a ticket
            .body("prices.seats[0]", euros(30)).body("prices.seats[1]", euros(20))
            .body("prices.seats[2]", euros(30)).body("prices.seats[3]", euros(25))
            .body("prices.seats[4]", euros(25));
    }

    @Test
    void guestOrderSendsPaymentMailOnlyAfterVerification() throws InterruptedException {
        String email = "test@example.invalid";
        String id = order(standing(2, email)).statusCode(201)
            .body("status", equalTo("email")).body("amount", euros(56)).body("payment", nullValue())
            .extract().path("id");
        assertEquals(1, mailsTo(email, 1).size());

        given().post("/api/orders/" + id + "/verify").then().statusCode(200).body("status", equalTo("payment"));
        given().post("/api/orders/" + id + "/verify").then().statusCode(409).body("code", equalTo("ALREADY_PROCESSED"));
        assertEquals(2, mailsTo(email, 2).size());
    }

    @Test
    void orderMailsAreSentForEachStepAndTicketsAfterPayment() throws InterruptedException {
        String email = "mail@example.invalid";
        String id = order(seated(List.of(table(0, 4, 2)), email)).statusCode(201).extract().path("id");
        List<Mail> mails = mailsTo(email, 1);
        assertEquals(1, mails.size());
        Mail confirm = mails.get(0);
        assertEquals("Bitte bestätige deine Ticket-Reservierung – Maturaball HTL Leonding", confirm.getSubject());
        assertTrue(confirm.getHtml().contains("E-Mail-Adresse bestätigen &amp; Tickets reservieren"));
        assertTrue(confirm.getHtml().contains("2 × Sitzplatz Bildersaal"));
        assertTrue(confirm.getHtml().contains("http://localhost:4200/#order/" + id + "?confirm=1"));
        assertTrue(confirm.getText().contains("#order/" + id + "?confirm=1"), "plain-text alternative");

        given().post("/api/orders/" + id + "/verify").then().statusCode(200).body("tickets", nullValue());
        mails = mailsTo(email, 2);
        assertEquals(2, mails.size());
        Mail invoice = mails.get(1);
        assertEquals("Rechnung & Zahlungsdaten – Maturaball HTL Leonding (" + id + ")", invoice.getSubject());
        assertTrue(invoice.getHtml().contains("AT43 2032 0325 0258 2484"));
        assertTrue(invoice.getHtml().contains("ASPKAT2LXXX"));
        assertTrue(invoice.getHtml().contains("Maturaball HTL Leonding"));
        assertTrue(invoice.getHtml().contains("Sitzgast " + id), "Verwendungszweck: Name + Bestellnummer");
        assertTrue(invoice.getHtml().contains("88,00 €"), "1 × 28 + 2 × 30 (Bildersaal)");
        assertEquals(1, invoice.getAttachments().size(), "EPC payment QR code");

        given().post("/api/admin/orders/" + id + "/payment").then().statusCode(200)
            .body("tickets.ticketNumber", contains("001001", "001002"))
            // The standard ticket carries the first seat; the second seat gets a seat card of its own.
            .body("tickets[0].category", equalTo("standing"))
            .body("tickets[0].seatLabel", equalTo("Bildersaal · Tisch 4"))
            .body("tickets[1].category", equalTo("seated"));
        given().post("/api/admin/orders/" + id + "/payment").then().statusCode(200);
        assertEquals(3, mailsTo(email, 3).size(), "marking paid twice sends one ticket mail");
        Mail ticketMail = mailbox.getMailsSentTo(email).get(2);
        assertEquals("Deine Eintrittskarten – Maturaball HTL Leonding", ticketMail.getSubject());
        assertTrue(ticketMail.getHtml().contains("001002"));
        assertTrue(ticketMail.getHtml().contains("Sitzplatzkarte (ohne Eintritt)"));
        assertEquals(2, ticketMail.getAttachments().size(), "one QR code per ticket");

        given().get("/api/orders/" + id + "/tickets/001001/qr").then().statusCode(200)
            .contentType("image/png");
        given().get("/api/orders/" + id + "/tickets/001003/qr").then().statusCode(404);
    }

    // ---- ticket identity ---------------------------------------------------

    private static String paid(Map<String, Object> body) {
        String id = confirmed(body);
        given().post("/api/admin/orders/" + id + "/payment").then().statusCode(200);
        return id;
    }

    /** What a scanner reads from the ticket's QR code. */
    private static String scannedToken(String orderId, String ticketNumber) throws Exception {
        byte[] png = given().get("/api/orders/" + orderId + "/tickets/" + ticketNumber + "/qr").then().statusCode(200)
            .extract().asByteArray();
        return decodeQr(png);
    }

    @Test
    void ticketsGetConsecutiveNumbersAndUnguessableQrTokens() throws Exception {
        String first = paid(standing(2, "eins@example.invalid"));
        String unpaid = confirmed(standing(1, "offen@example.invalid"));
        given().get("/api/orders/" + unpaid).then().body("tickets", nullValue());
        String second = paid(seated(List.of(table(1, 151, 1)), "zwei@example.invalid"));

        given().get("/api/orders/" + first).then()
            .body("tickets.ticketNumber", contains("001001", "001002"))
            .body("tickets[0].category", equalTo("standing"))
            .body("tickets[0].printedTicket", equalTo(false));
        given().get("/api/orders/" + second).then()
            .body("tickets.ticketNumber", contains("001003"))
            .body("tickets[0].seatLabel", equalTo("Parksaal · Tisch 151"));

        String token = scannedToken(first, "001001");
        assertTrue(token.matches("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}"), token);
        org.junit.jupiter.api.Assertions.assertNotEquals(token, scannedToken(first, "001002"));
        given().get("/api/orders/" + first).then().body(org.hamcrest.Matchers.not(
            org.hamcrest.Matchers.containsString(token)));
        // A ticket of another order is not served under this order.
        given().get("/api/orders/" + first + "/tickets/001003/qr").then().statusCode(404);
    }

    @Test
    void printedOrdersUseThePrintedNumberRangeAndDigitalOrdersStartAboveIt() {
        Map<String, Object> printed = new java.util.HashMap<>(standing(2, "druck@example.invalid"));
        printed.put("printed", true);
        String digital = paid(standing(1, "digital@example.invalid"));
        String card = paid(printed);
        Map<String, Object> printed2 = new java.util.HashMap<>(standing(1, "druck2@example.invalid"));
        printed2.put("printed", true);
        String card2 = paid(printed2);

        given().get("/api/orders/" + digital).then().body("tickets.ticketNumber", contains("001001"));
        given().get("/api/orders/" + card).then()
            .body("tickets.ticketNumber", contains("000001", "000002"))
            .body("tickets[0].printedTicket", equalTo(true));
        given().get("/api/orders/" + card2).then().body("tickets.ticketNumber", contains("000003"));
    }

    @Test
    void thePrintedRangeCannotBeOversoldByUnpaidOrders() {
        // 1000 numbers for printed cards: 100 open orders of 10 fill the range before anything is paid.
        for (int i = 0; i < 100; i++) {
            Map<String, Object> body = new java.util.HashMap<>(standing(10, "voll" + i + "@example.invalid"));
            body.put("printed", true);
            given().contentType(ContentType.JSON).body(body).post("/api/orders").then().statusCode(201);
        }
        Map<String, Object> one = new java.util.HashMap<>(standing(1, "zuviel@example.invalid"));
        one.put("printed", true);
        given().contentType(ContentType.JSON).body(one).post("/api/orders").then().statusCode(409)
            .body("code", equalTo("PRINTED_SOLD_OUT"));
        // Digital-only tickets are not affected.
        given().contentType(ContentType.JSON).body(standing(1, "digital@example.invalid")).post("/api/orders")
            .then().statusCode(201);
    }

    @Test
    void confirmationGeneratesPaymentDetailsAndScannableGiroCode() throws Exception {
        Map<String, Object> body = new java.util.HashMap<>(seated(List.of(table(2, 202, 2)), "zahlung@example.invalid"));
        body.put("name", "Jörg Müßig");
        String id = order(body).statusCode(201).extract().path("id");
        String reference = given().post("/api/orders/" + id + "/verify").then().statusCode(200)
            .body("payment.iban", equalTo("AT432032032502582484"))
            .body("payment.bic", equalTo("ASPKAT2LXXX"))
            .body("payment.recipient", equalTo("Maturaball HTL Leonding"))
            .body("payment.amount", euros(88))
            .body("payment.purpose", equalTo("Jörg Müßig " + id))
            .extract().path("payment.reference");
        assertTrue(reference.matches("BALL-2026-\\d{5}"), reference);

        // EPC069-12: exactly 11 lines, no trailing newline, remittance text = name + booking number (ASCII).
        String expected = String.join("\n", "BCD", "002", "1", "SCT", "ASPKAT2LXXX", "Maturaball HTL Leonding",
            "AT432032032502582484", "EUR88.00", "", "", "Joerg Muessig " + id);
        given().get("/api/orders/" + id).then().body("payment.epcQrPayload", equalTo(expected));

        // The PNG on the order page decodes to exactly that text.
        byte[] png = given().get("/api/orders/" + id + "/payment-qr").then().statusCode(200)
            .contentType("image/png").extract().asByteArray();
        assertEquals(expected, decodeQr(png));
        // ... and so does the image embedded in the invoice mail.
        var image = mailsTo("zahlung@example.invalid", 2).get(1).getAttachments().getFirst();
        assertTrue(image.isInlineAttachment());
        assertEquals("image/png", image.getContentType());
        assertEquals("<epc@maturaball>", image.getContentId());
        List<Byte> bytes = io.smallrye.mutiny.Multi.createFrom().publisher(image.getData()).collect().asList()
            .await().indefinitely();
        byte[] data = new byte[bytes.size()];
        for (int i = 0; i < data.length; i++) {
            data[i] = bytes.get(i);
        }
        assertEquals(expected, decodeQr(data));

        given().post("/api/admin/orders/" + id + "/cancel").then().body("payment", nullValue());
        given().get("/api/orders/" + id + "/payment-qr").then().statusCode(404);
    }

    @Test
    void printedTicketsAddSurchargeAndArePaidInCash() throws InterruptedException {
        String email = "druck@example.invalid";
        given().get("/api/inventory").then().body("printedTicketFee", euros(3));
        Map<String, Object> body = new java.util.HashMap<>(standing(2, email));
        body.put("printed", true);
        String id = order(body).statusCode(201)
            .body("printed", equalTo(true)).body("printFee", euros(6)).body("amount", euros(62))
            .extract().path("id");
        assertTrue(mailsTo(email, 1).getFirst().getHtml().contains("Gedruckte Ballkarten"));

        given().post("/api/orders/" + id + "/verify").then().statusCode(200)
            .body("payment.amount", euros(62))
            .body("payment.epcQrPayload", org.hamcrest.Matchers.containsString("\nEUR62.00\n"));
        String invoice = mailsTo(email, 2).get(1).getHtml();
        assertTrue(invoice.contains("inkl. gedruckter Ballkarten"));
        assertTrue(invoice.contains("bar bei unserem Ticketverkauf"));
        assertTrue(invoice.contains("In der Banking-App scannen (nicht Handykamera)"));

        given().queryParam("method", "cash")
            .post("/api/admin/orders/" + id + "/payment").then().statusCode(200)
            .body("status", equalTo("paid")).body("paymentMethod", equalTo("cash"))
            .body("paidAt", org.hamcrest.Matchers.notNullValue());
        assertTrue(mailsTo(email, 3).get(2).getHtml().contains("abholen"));
    }

    @Test
    void committeeOrdersGetTheirTicketsByMailButCountAsZeroRevenue() throws InterruptedException {
        String email = "komitee@example.invalid";
        String committee = confirmed(standing(2, email));
        String paid = confirmed(standing(1, "zahler@example.invalid"));
        given().post("/api/admin/orders/" + paid + "/payment").then().statusCode(200);

        given().queryParam("method", "committee").post("/api/admin/orders/" + committee + "/payment").then()
            .statusCode(200).body("status", equalTo("paid")).body("paymentMethod", equalTo("committee"))
            .body("tickets", hasSize(2));
        Mail tickets = mailsTo(email, 3).get(2);
        assertTrue(tickets.getHtml().contains("Komitee"), "committee badge");
        assertTrue(tickets.getHtml().contains("gratis"));
        assertTrue(!tickets.getHtml().contains("Deine Zahlung über"), "no payment wording");

        // Only the paying order counts as revenue; the committee tickets still count as paid tickets.
        given().get("/api/admin/stats").then().statusCode(200)
            .body("paidRevenue", euros(28)).body("ordersPaid", equalTo(2))
            .body("categories[0].paid", equalTo(3)).body("categories[0].paidRevenue", euros(28))
            .body("committee.orders", equalTo(1)).body("committee.tickets", equalTo(2))
            .body("committee.seats", equalTo(0));

        given().queryParam("method", "irgendwas").post("/api/admin/orders/" + confirmed(standing(1, "x@example.invalid"))
            + "/payment").then().statusCode(400).body("code", equalTo("INVALID_PAYMENT_METHOD"));
    }

    @Test
    void digitalOnlyOrdersHaveNoSurchargeAndDefaultToTransfer() {
        String id = confirmed(standing(2, "digital@example.invalid"));
        given().get("/api/orders/" + id).then().body("printed", equalTo(false)).body("printFee", euros(0))
            .body("amount", euros(56)).body("paidAt", nullValue());
        given().post("/api/admin/orders/" + id + "/payment").then().body("paymentMethod", equalTo("transfer"));
    }

    @Test
    void unconfirmedOrdersHaveNoGiroCode() {
        String id = order(standing(1, "frueh@example.invalid")).statusCode(201).extract().path("id");
        given().get("/api/orders/" + id + "/payment-qr").then().statusCode(404);
    }

    /** Reads a QR code PNG back with ZXing, as a banking app's scanner would. */
    private static String decodeQr(byte[] png) throws Exception {
        java.awt.image.BufferedImage img = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(png));
        int[] pixels = img.getRGB(0, 0, img.getWidth(), img.getHeight(), null, 0, img.getWidth());
        var source = new com.google.zxing.RGBLuminanceSource(img.getWidth(), img.getHeight(), pixels);
        var bitmap = new com.google.zxing.BinaryBitmap(new com.google.zxing.common.HybridBinarizer(source));
        return new com.google.zxing.qrcode.QRCodeReader().decode(bitmap).getText();
    }

    private static Map<String, Object> mixed(int standingQty, List<Map<String, Integer>> tables, String email) {
        return Map.of("name", "Mischgast", "email", email, "mode", "guest", "standingQty", standingQty,
            "tables", tables, "consent", true);
    }

    @Test
    void oneOrderCombinesStandardTicketsAndSeats() throws InterruptedException {
        String email = "misch@example.invalid";
        String id = order(mixed(2, List.of(table(2, 200, 2)), email)).statusCode(201)
            .body("qty", equalTo(4)).body("standingQty", equalTo(2)).body("seatedQty", equalTo(2))
            .body("standingUnitPrice", euros(28)).body("seatedAmount", euros(60))
            .body("seatLines[0].hallName", equalTo("Festsaalgalerie")).body("seatLines[0].qty", equalTo(2))
            .body("seatLines[0].unitPrice", euros(30)).body("cards", equalTo(2))
            .body("amount", euros(116)).body("seats.table", contains(200, 200)).body("seats.seat", contains(1, 2))
            .extract().path("id");
        assertEquals(2, standingReserved());
        assertEquals(2, occupiedSeats());

        String verification = mailsTo(email, 1).getFirst().getText();
        assertTrue(verification.contains("2 × Standard-Ticket à 28,00"), verification);
        assertTrue(verification.contains("2 × Sitzplatz Festsaalgalerie à 30,00"), verification);
        assertTrue(verification.contains("Festsaalgalerie · Tisch 200 · 2 Plätze"), verification);

        given().post("/api/orders/" + id + "/verify").then().statusCode(200).body("payment.amount", euros(116));
        // One ticket per person: both standard tickets carry a seat.
        given().post("/api/admin/orders/" + id + "/payment?method=transfer").then().statusCode(200)
            .body("tickets", hasSize(2))
            .body("tickets.category", equalTo(List.of("standing", "standing")))
            .body("tickets[0].seat.table", equalTo(200))
            .body("tickets[1].seat.seat", equalTo(2));
        String tickets = mailsTo(email, 3).getLast().getText();
        assertTrue(tickets.contains("2 × Standard-Ticket + 2 × Sitzplatz"), tickets);

        given().post("/api/admin/orders/" + id + "/cancel").then().statusCode(200);
        assertEquals(0, standingReserved());
        assertEquals(0, occupiedSeats());
    }

    @Test
    void adminStatsSplitPaidPendingAndUnconfirmedRevenueExactly() {
        // Paid: 2 standard tickets + printed cards (2 × 28 + 2 × 3 = 62)
        Map<String, Object> printed = new java.util.HashMap<>(standing(2, "bezahlt@example.invalid"));
        printed.put("printed", true);
        String paid = confirmed(printed);
        given().post("/api/admin/orders/" + paid + "/payment?method=cash").then().statusCode(200);
        // Awaiting payment: 1 standard + 1 Parksaal seat (28 + 20 = 48)
        confirmed(mixed(1, List.of(table(1, 150, 1)), "offen@example.invalid"));
        // E-mail not confirmed yet: 1 standard + 1 Parksaal seat (48)
        order(seated(List.of(table(1, 150, 1)), "unbestaetigt@example.invalid")).statusCode(201);
        // Cancelled: counts nowhere
        String cancelled = order(standing(3, "storno@example.invalid")).statusCode(201).extract().path("id");
        given().post("/api/admin/orders/" + cancelled + "/cancel").then().statusCode(200);

        given().get("/api/admin/stats").then().statusCode(200)
            .body("paidRevenue", euros(62)).body("pendingRevenue", euros(48))
            .body("expectedRevenue", euros(110)).body("unconfirmedRevenue", euros(48))
            .body("ordersPaid", equalTo(1)).body("ordersAwaitingPayment", equalTo(1))
            .body("ordersUnconfirmed", equalTo(1)).body("ordersCancelled", equalTo(1))
            .body("categories.type", equalTo(List.of("standing", "seated")))
            .body("categories[0].name", equalTo("Standard-Ticket"))
            .body("categories[0].unitPrice", euros(28))
            .body("categories[0].capacity", equalTo(2000))
            .body("categories[0].paid", equalTo(2)).body("categories[0].awaitingPayment", equalTo(1))
            .body("categories[0].unconfirmed", equalTo(1)).body("categories[0].free", equalTo(1996))
            .body("plannedTickets", equalTo(1800))
            .body("categories[0].paidRevenue", euros(56)).body("categories[0].pendingRevenue", euros(28))
            .body("categories[1].unitPrice", euros(20))
            .body("categories[1].capacity", equalTo(802))
            .body("categories[1].paid", equalTo(0)).body("categories[1].awaitingPayment", equalTo(1))
            .body("categories[1].unconfirmed", equalTo(1)).body("categories[1].free", equalTo(800))
            .body("categories[1].paidRevenue", euros(0)).body("categories[1].pendingRevenue", euros(20))
            .body("printed.fee", euros(3)).body("printed.tickets", equalTo(2))
            .body("printed.paidTickets", equalTo(2)).body("printed.paidRevenue", euros(6))
            .body("printed.pendingRevenue", euros(0));

        // Admins only
        RestAssured.requestSpecification = null;
        given().get("/api/admin/stats").then().statusCode(401);
    }

    @Test
    void mixedOrdersNeedAtLeastOneTicketAndRespectTheLimit() {
        order(mixed(0, List.of(), "leer@example.invalid")).statusCode(400).body("code", equalTo("INVALID_QUANTITY"));
        // Up to 10 tickets plus up to 10 seats per order
        order(mixed(11, List.of(), "viel@example.invalid")).statusCode(400).body("code", equalTo("INVALID_QUANTITY"));
        order(mixed(1, List.of(table(0, 2, 11)), "viele-plaetze@example.invalid")).statusCode(400)
            .body("code", equalTo("INVALID_SEATS"));
        order(mixed(-1, List.of(table(0, 2, 1)), "minus@example.invalid")).statusCode(400);
        // A seat is a surcharge: seats only together with at least one standard ticket
        order(mixed(0, List.of(table(0, 5, 4)), "nur-sitz@example.invalid")).statusCode(400)
            .body("code", equalTo("STANDARD_TICKET_REQUIRED"));
        // One standard ticket is enough for several seats. Table 5 in the Bildersaal has 4 seats: all of them.
        order(mixed(1, List.of(table(0, 5, 4)), "ein-ticket@example.invalid")).statusCode(201)
            .body("standingQty", equalTo(1)).body("seatedQty", equalTo(4)).body("amount", euros(148))
            .body("cards", equalTo(4));
        order(mixed(10, List.of(table(0, 2, 10)), "voll-ausgenutzt@example.invalid")).statusCode(201)
            .body("qty", equalTo(20)).body("amount", euros(580));
        order(mixed(3, List.of(), "nur-standard@example.invalid")).statusCode(201)
            .body("seatedQty", equalTo(0)).body("amount", euros(84));
        // A full table rejects the whole mixed order: no standard tickets are booked either
        order(mixed(2, List.of(table(0, 5, 1)), "zu-spaet@example.invalid")).statusCode(409)
            .body("code", equalTo("SEAT_TAKEN"));
        assertEquals(14, standingReserved());
    }

    @Test
    void seatConflictIsRejectedAndCancellationReleasesSeats() {
        // Table 5 in the Bildersaal has 4 seats.
        String id = order(seated(List.of(table(0, 5, 3)), "sitz@example.invalid")).statusCode(201)
            .body("qty", equalTo(4)).body("amount", euros(118)).body("seats.seat", contains(1, 2, 3))
            .extract().path("id");
        assertEquals(3, occupiedSeats());

        order(seated(List.of(table(0, 5, 2)), "konflikt@example.invalid")).statusCode(409)
            .body("code", equalTo("SEAT_TAKEN")).body("tables", equalTo(List.of(table(0, 5, 1))));
        given().get("/api/admin/orders").then().body("$", hasSize(1));
        // Several orders can share a table.
        order(seated(List.of(table(0, 5, 1)), "rest@example.invalid")).statusCode(201).body("seats.seat", contains(4));

        given().post("/api/admin/orders/" + id + "/cancel").then().statusCode(200).body("status", equalTo("cancelled"))
            .body("seats", hasSize(3));
        assertEquals(1, occupiedSeats());
        order(seated(List.of(table(0, 5, 3)), "nachruecker@example.invalid")).statusCode(201);
    }

    @Test
    void oneOrderCanTakeSeatsAtSeveralTables() {
        order(seated(List.of(table(0, 2, 4), table(3, 50, 2)), "mehrere@example.invalid")).statusCode(201)
            .body("qty", equalTo(7)).body("seats", hasSize(6))
            .body("seatLines.hallName", equalTo(List.of("Bildersaal", "Roter Saal")))
            .body("seatedAmount", euros(4 * 30 + 2 * 25));
        order(seated(List.of(table(0, 3, 4), table(3, 51, 3), table(0, 4, 4)), "zuviel@example.invalid"))
            .statusCode(400)
            .body("code", equalTo("INVALID_SEATS"));
    }

    @Test
    void expiredSeatReservationsAreReleased() {
        String expired = order(seated(List.of(table(0, 14, 2)), "spaet@example.invalid")).statusCode(201)
            .extract().path("id");
        String confirmed = confirmed(seated(List.of(table(0, 14, 2)), "puenktlich@example.invalid"));
        assertEquals(4, occupiedSeats(), "table 14 (4 seats) is full");

        // Run the cleanup as if the timeout (15 minutes) had passed.
        assertEquals(1, seatService.releaseExpired(Instant.now().plus(Duration.ofMinutes(16))));
        assertEquals(2, occupiedSeats());
        given().get("/api/orders/" + expired).then().body("status", equalTo("cancelled"));
        given().post("/api/orders/" + expired + "/verify").then().statusCode(409)
            .body("code", equalTo("RESERVATION_EXPIRED"));
        given().get("/api/orders/" + confirmed).then().body("status", equalTo("payment"));
        order(seated(List.of(table(0, 14, 2)), "neu@example.invalid")).statusCode(201);
    }

    @Test
    void onlyVerifiedOrdersCanBeMarkedPaid() {
        String unverified = order(standing(1, "offen@example.invalid")).statusCode(201).extract().path("id");
        String verified = confirmed(standing(2, "bestaetigt@example.invalid"));
        given().post("/api/admin/orders/" + unverified + "/payment").then().statusCode(409)
            .body("code", equalTo("NOT_PAYABLE"));
        given().post("/api/admin/orders/" + verified + "/payment").then().statusCode(200).body("status", equalTo("paid"));
        given().post("/api/admin/orders/" + verified + "/payment").then().statusCode(200).body("status", equalTo("paid"));
        given().get("/api/admin/orders").then()
            .body("findAll { it.status == 'paid' }.amount.sum()", euros(56))
            .body("findAll { it.status == 'email' }.amount.sum()", euros(28));
    }

    @Test
    void reservationsHoldInventoryUntilCancelled() {
        String id = confirmed(standing(3, "rest@example.invalid"));
        assertEquals(3, standingReserved());
        given().post("/api/admin/orders/" + id + "/payment").then().statusCode(200);
        assertEquals(3, standingReserved());
        given().post("/api/admin/orders/" + id + "/cancel").then().statusCode(200);
        assertEquals(0, standingReserved());
    }

    @Test
    void invalidQuantitiesAndSoldOutStandingAreRejected() {
        order(standing(11, "zuviel@example.invalid")).statusCode(400).body("code", equalTo("INVALID_QUANTITY"));
        order(seated(List.of(table(0, 1, 1)), "ungueltig@example.invalid")).statusCode(400);
        order(seated(List.of(table(1, 153, 1), table(1, 153, 1)), "doppelt@example.invalid")).statusCode(400);
        // 2000 admission tickets in total; seat buyers need one of them too.
        for (int i = 0; i < 199; i++) {
            order(standing(10, "voll" + i + "@example.invalid")).statusCode(201);
        }
        // 1990 of 2000 reserved: 10 left, 9 of them with seats.
        order(mixed(10, List.of(table(0, 2, 9)), "rest@example.invalid")).statusCode(201);
        order(standing(1, "rest@example.invalid")).statusCode(409).body("code", equalTo("STANDING_UNAVAILABLE"));
        // Seats are still free, but without an admission ticket nobody can book them any more.
        order(seated(List.of(table(0, 3, 1)), "nur-sitz@example.invalid")).statusCode(409)
            .body("code", equalTo("STANDING_UNAVAILABLE"));
    }

    @Test
    void idempotencyKeyPreventsDuplicateOrders() throws InterruptedException {
        String first = given().contentType(ContentType.JSON).header("Idempotency-Key", "k-1")
            .body(standing(1, "retry@example.invalid")).post("/api/orders").then().statusCode(201).extract().path("id");
        String second = given().contentType(ContentType.JSON).header("Idempotency-Key", "k-1")
            .body(standing(1, "retry@example.invalid")).post("/api/orders").then().extract().path("id");
        assertEquals(first, second);
        assertEquals(1, standingReserved());
        Thread.sleep(200);
        assertEquals(1, mailbox.getMailsSentTo("retry@example.invalid").size(), "no second confirmation mail");
    }

    @Test
    void unknownOrdersAreNotFound() {
        given().get("/api/orders/BALL-UNKNOWN").then().statusCode(404);
        given().post("/api/orders/BALL-UNKNOWN/verify").then().statusCode(404);
        var created = order(standing(1, "mine@example.invalid")).extract();
        String id = created.path("id");
        RestAssured.requestSpecification = null; // without the admin token
        given().get("/api/orders/" + id).then().statusCode(404);
        given().queryParam("t", (String) created.path("accessToken")).get("/api/orders/" + id).then().statusCode(200);
    }

    @Test
    void demoEndpointsAreGone() {
        given().post("/api/demo/reset").then().statusCode(404);
        given().get("/api/mail").then().statusCode(404);
    }
}
