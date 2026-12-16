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
        return Map.of("name", "Sitzgast", "email", email, "mode", "guest", "type", "seated", "qty", 0,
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

    private static final Pattern LOGIN_LINK = Pattern.compile("#login/([0-9a-f-]{36})");

    /** The login link's token from the last login mail sent to {@code email}. */
    private String loginToken(String email) throws InterruptedException {
        List<Mail> mails = mailsTo(email, 1);
        Matcher m = LOGIN_LINK.matcher(mails.getLast().getHtml());
        assertTrue(m.find(), "login link in mail");
        return m.group(1);
    }

    private ValidatableResponse login(String email) throws InterruptedException {
        mailbox.clear();
        given().contentType(ContentType.JSON).body(Map.of("name", "Test Person", "email", email))
            .post("/api/login-requests").then().statusCode(204);
        return given().post("/api/login-requests/" + loginToken(email) + "/confirm").then().statusCode(200);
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
            .body("standingCapacity", equalTo(1104))
            .body("occupiedSeats", hasSize(0))
            .body("halls", equalTo(List.of("Bildersaal", "Parksaal", "Festsaalgalerie", "Roter Saal", "Bildersaalgalerie")))
            .body("tables", hasSize(82))
            .body("tables[0].number", equalTo(1))
            .body("tables[0].label", equalTo("Lehrertisch"))
            .body("tables[0].sellable", equalTo(false))
            .body("tables[0].right", equalTo(15))
            .body("maxPerOrder", equalTo(6))
            .body("prices.standing", euros(35))
            .body("prices.seated", euros(45));
    }

    @Test
    void guestOrderSendsPaymentMailOnlyAfterVerification() throws InterruptedException {
        String email = "test@example.invalid";
        String id = order(standing(2, email)).statusCode(201)
            .body("status", equalTo("email")).body("amount", euros(70)).body("payment", nullValue())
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
        assertTrue(confirm.getHtml().contains("2 × Sitzplatz-Ticket"));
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
        assertTrue(invoice.getHtml().contains("90,00 €"));
        assertEquals(1, invoice.getAttachments().size(), "EPC payment QR code");

        given().post("/api/admin/orders/" + id + "/payment").then().statusCode(200)
            .body("tickets.ticketNumber", contains("CARS-0001", "CARS-0002"))
            .body("tickets[0].category", equalTo("seated"))
            .body("tickets[0].seatLabel", equalTo("Bildersaal · Tisch 4"));
        given().post("/api/admin/orders/" + id + "/payment").then().statusCode(200);
        assertEquals(3, mailsTo(email, 3).size(), "marking paid twice sends one ticket mail");
        Mail ticketMail = mailbox.getMailsSentTo(email).get(2);
        assertEquals("Deine Eintrittskarten – Maturaball HTL Leonding", ticketMail.getSubject());
        assertTrue(ticketMail.getHtml().contains("CARS-0002"));
        assertTrue(ticketMail.getHtml().contains("Sitzplatz-Ticket"));
        assertEquals(2, ticketMail.getAttachments().size(), "one QR code per ticket");

        given().get("/api/orders/" + id + "/tickets/CARS-0001/qr").then().statusCode(200)
            .contentType("image/png");
        given().get("/api/orders/" + id + "/tickets/CARS-0003/qr").then().statusCode(404);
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
            .body("tickets.ticketNumber", contains("CARS-0001", "CARS-0002"))
            .body("tickets[0].category", equalTo("standing"))
            .body("tickets[0].printedTicket", equalTo(false));
        given().get("/api/orders/" + second).then()
            .body("tickets.ticketNumber", contains("CARS-0003"))
            .body("tickets[0].seatLabel", equalTo("Parksaal · Tisch 151"));

        String token = scannedToken(first, "CARS-0001");
        assertTrue(token.matches("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}"), token);
        assertTrue(!token.contains("CARS"), "QR code holds only the random token");
        org.junit.jupiter.api.Assertions.assertNotEquals(token, scannedToken(first, "CARS-0002"));
        given().get("/api/orders/" + first).then().body(org.hamcrest.Matchers.not(
            org.hamcrest.Matchers.containsString(token)));
        // A ticket of another order is not served under this order.
        given().get("/api/orders/" + first + "/tickets/CARS-0003/qr").then().statusCode(404);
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
            .body("payment.amount", euros(90))
            .body("payment.purpose", equalTo("Jörg Müßig " + id))
            .extract().path("payment.reference");
        assertTrue(reference.matches("BALL-2026-\\d{5}"), reference);

        // EPC069-12: exactly 11 lines, no trailing newline, remittance text = name + booking number (ASCII).
        String expected = String.join("\n", "BCD", "002", "1", "SCT", "ASPKAT2LXXX", "Maturaball HTL Leonding",
            "AT432032032502582484", "EUR90.00", "", "", "Joerg Muessig " + id);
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
        given().get("/api/inventory").then().body("printedTicketFee", euros(1.5));
        Map<String, Object> body = new java.util.HashMap<>(standing(2, email));
        body.put("printed", true);
        String id = order(body).statusCode(201)
            .body("printed", equalTo(true)).body("printFee", euros(3)).body("amount", euros(73))
            .extract().path("id");
        assertTrue(mailsTo(email, 1).getFirst().getHtml().contains("Gedruckte Ballkarten"));

        given().post("/api/orders/" + id + "/verify").then().statusCode(200)
            .body("payment.amount", euros(73))
            .body("payment.epcQrPayload", org.hamcrest.Matchers.containsString("\nEUR73.00\n"));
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
    void digitalOnlyOrdersHaveNoSurchargeAndDefaultToTransfer() {
        String id = confirmed(standing(2, "digital@example.invalid"));
        given().get("/api/orders/" + id).then().body("printed", equalTo(false)).body("printFee", euros(0))
            .body("amount", euros(70)).body("paidAt", nullValue());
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

    @Test
    void seatConflictIsRejectedAndCancellationReleasesSeats() {
        // Table 5 in the Bildersaal has 4 seats.
        String id = order(seated(List.of(table(0, 5, 3)), "sitz@example.invalid")).statusCode(201)
            .body("qty", equalTo(3)).body("amount", euros(135)).body("seats.seat", contains(1, 2, 3))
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
            .body("qty", equalTo(6)).body("seats", hasSize(6));
        order(seated(List.of(table(0, 2, 4), table(3, 50, 3)), "zuviel@example.invalid")).statusCode(400)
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
            .body("findAll { it.status == 'paid' }.amount.sum()", euros(70))
            .body("findAll { it.status == 'email' }.amount.sum()", euros(35));
    }

    @Test
    void studentOrderRequiresConfirmedLogin() throws InterruptedException {
        String email = "test@students.htl-leonding.ac.at";
        Map<String, Object> student = Map.of("name", "Schüler", "email", email,
            "mode", "student", "type", "standing", "qty", 1, "tables", List.of(), "consent", true);
        order(student).statusCode(403).body("code", equalTo("LOGIN_REQUIRED"));

        given().contentType(ContentType.JSON).body(Map.of("name", "Schüler", "email", "test@example.invalid"))
            .post("/api/login-requests").then().statusCode(400);
        given().contentType(ContentType.JSON).body(Map.of("name", "Schüler", "email", email))
            .post("/api/login-requests").then().statusCode(204);
        Mail loginMail = mailsTo(email, 1).getFirst();
        assertEquals("Dein Anmeldelink – Maturaball HTL Leonding", loginMail.getSubject());
        String token = loginToken(email);

        given().post("/api/login-requests/" + token + "/confirm").then().statusCode(200).body("email", equalTo(email));
        given().post("/api/login-requests/" + token + "/confirm").then().statusCode(409);

        order(student).statusCode(201).body("mode", equalTo("student"));
    }

    @Test
    void loginClassifiesSchoolAddresses() throws InterruptedException {
        login("if220123@htl-leonding.ac.at").body("role", equalTo("student")).body("isGraduatingClass", equalTo(true));
        login("hb230456@htl-leonding.ac.at").body("role", equalTo("student")).body("isGraduatingClass", equalTo(false));
        login("max.mustermann@htl-leonding.ac.at").body("role", equalTo("teacher"))
            .body("isGraduatingClass", equalTo(false));
        login("test@students.htl-leonding.ac.at").body("role", equalTo("guest"));
        login("ballkomitee@htl-leonding.ac.at").body("role", equalTo("admin"));
        given().post("/api/login-requests/not-a-uuid/confirm").then().statusCode(404);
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
        order(standing(7, "zuviel@example.invalid")).statusCode(400).body("code", equalTo("INVALID_QUANTITY"));
        order(seated(List.of(table(0, 1, 1)), "ungueltig@example.invalid")).statusCode(400);
        order(seated(List.of(table(1, 153, 1), table(1, 153, 1)), "doppelt@example.invalid")).statusCode(400);
        for (int i = 0; i < 183; i++) {
            order(standing(6, "voll" + i + "@example.invalid")).statusCode(201);
        }
        // 1098 of 1104 reserved: 6 left.
        order(standing(6, "rest@example.invalid")).statusCode(201);
        order(standing(1, "rest@example.invalid")).statusCode(409).body("code", equalTo("STANDING_UNAVAILABLE"));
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
        String id = order(standing(1, "mine@example.invalid")).extract().path("id");
        given().queryParam("id", id).queryParam("id", "BALL-UNKNOWN").get("/api/orders").then()
            .body("id", equalTo(List.of(id)));
    }

    @Test
    void demoEndpointsAreGone() {
        given().post("/api/demo/reset").then().statusCode(404);
        given().get("/api/mail").then().statusCode(404);
    }
}
