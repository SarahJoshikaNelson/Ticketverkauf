package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.mailer.Mail;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.acme.ball.service.OrderService;
import org.acme.ball.service.PresaleService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Public config, 7-day payment deadline (shown and enforced) and the presale date parsing. */
@QuarkusTest
class PresaleAndDeadlineTest {

    private static final ZoneId VIENNA = ZoneId.of("Europe/Vienna");

    @Inject
    OrderService orders;

    @Inject
    MockMailbox mailbox;

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        mailbox.clear();
        AdminAuth.authenticate();
    }

    private static String order(String email, Map<String, Integer> table) {
        Map<String, Object> body = Map.of("name", "Frist", "email", email, "mode", "guest", "type", "seated",
            "qty", 0, "tables", List.of(table), "consent", true, "printed", false);
        return given().contentType(ContentType.JSON).body(body).post("/api/orders").then().statusCode(201)
            .extract().path("id");
    }

    private List<Mail> mailsTo(String address, int expected) throws InterruptedException {
        for (int i = 0; i < 50 && mailbox.getMailsSentTo(address).size() < expected; i++) {
            Thread.sleep(50);
        }
        return mailbox.getMailsSentTo(address);
    }

    @Test
    void configTellsTheFrontendAboutPresaleSupportAndDeadline() {
        given().get("/api/config").then().statusCode(200)
            .body("presaleStatus", equalTo("ACTIVE"))
            .body("presaleStart", equalTo("2020-01-01T00:00:00+01:00"))
            .body("supportEmail", equalTo("nelsonsarahjoshika@gmail.com"))
            .body("paymentDeadlineDays", equalTo(7));
    }

    @Test
    void ordersShowTheDueDateSevenDaysAfterTheReservation() throws Exception {
        String id = order("frist@example.invalid", Map.of("hall", 0, "table", 2, "qty", 1));
        String due = given().get("/api/orders/" + id).then().extract().path("paymentDueAt");
        LocalDate expected = LocalDate.now(VIENNA).plusDays(7);
        OffsetDateTime dueAt = OffsetDateTime.parse(due);
        assertEquals(expected, dueAt.atZoneSameInstant(VIENNA).toLocalDate());
        assertEquals(LocalTime.of(23, 59, 59), dueAt.atZoneSameInstant(VIENNA).toLocalTime().withNano(0));

        String date = expected.format(DateTimeFormatter.ofPattern("dd.MM.yyyy"));
        Mail confirm = mailsTo("frist@example.invalid", 1).getFirst();
        assertTrue(confirm.getHtml().contains("Zahlungsfrist für Überweisungen: 7 Tage ab Reservierung"));
        assertTrue(confirm.getHtml().contains("Nicht rechtzeitig bezahlte Reservierungen werden automatisch storniert."));
        assertTrue(confirm.getHtml().contains(date), "due date in the mail");
        assertTrue(confirm.getText().contains("fällig bis " + date));
        assertTrue(confirm.getHtml().contains("mailto:nelsonsarahjoshika@gmail.com"), "support contact");

        given().post("/api/orders/" + id + "/verify").then().statusCode(200).body("paymentDueAt", equalTo(due));
        Mail invoice = mailsTo("frist@example.invalid", 2).get(1);
        assertTrue(invoice.getHtml().contains("Zahlungsfrist für Überweisungen: 7 Tage ab Reservierung"));
        assertTrue(invoice.getHtml().contains(date));

        given().post("/api/admin/orders/" + id + "/payment").then().statusCode(200).body("paymentDueAt", nullValue());
    }

    @Test
    void unpaidReservationsAreCancelledAfterTheDeadlineAndFreeTheirSeats() {
        String unconfirmed = order("a@example.invalid", Map.of("hall", 1, "table", 150, "qty", 1));
        String confirmed = order("b@example.invalid", Map.of("hall", 1, "table", 150, "qty", 1));
        given().post("/api/orders/" + confirmed + "/verify").then().statusCode(200);
        String paid = order("c@example.invalid", Map.of("hall", 1, "table", 150, "qty", 1));
        given().post("/api/orders/" + paid + "/verify").then().statusCode(200);
        given().post("/api/admin/orders/" + paid + "/payment").then().statusCode(200);

        Instant now = Instant.now();
        assertEquals(List.of(), orders.cancelOverdue(now.plus(Duration.ofDays(6))), "still within the deadline");
        assertEquals(List.of(confirmed), orders.cancelOverdue(now.plus(Duration.ofDays(9))).stream()
            .filter(confirmed::equals).toList());

        given().get("/api/orders/" + confirmed).then().body("status", equalTo("cancelled"));
        given().get("/api/orders/" + paid).then().body("status", equalTo("paid"));
        // The unconfirmed seated order had already lost its 15-minute hold: also cancelled, seat free.
        given().get("/api/orders/" + unconfirmed).then().body("status", equalTo("cancelled"));
        given().get("/api/inventory").then().body("occupiedSeats", equalTo(List.of(Map.of("hall", 1, "table", 150, "seat", 3))));
    }

    @Test
    void presaleDatesAcceptCommonFormats() {
        assertEquals(OffsetDateTime.parse("2027-01-10T18:00:00+01:00").toInstant(),
            PresaleService.parse("X", Optional.of("2027-01-10T18:00:00+01:00")));
        assertEquals(OffsetDateTime.parse("2027-01-10T18:00:00+01:00").toInstant(),
            PresaleService.parse("X", Optional.of("2027-01-10T18:00")), "local time = Vienna");
        assertEquals(OffsetDateTime.parse("2027-01-10T00:00:00+01:00").toInstant(),
            PresaleService.parse("X", Optional.of("2027-01-10")));
        assertEquals(null, PresaleService.parse("X", Optional.of("  ")));
        assertThrows(IllegalStateException.class, () -> PresaleService.parse("PRESALE_START", Optional.of("morgen")));
    }
}
