package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.comparesEqualTo;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;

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
import org.acme.ball.service.SeatService;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Ports the Maturaball prototype's booking/finance checks (Prototype/maturaball/tests) to the API. */
@QuarkusTest
class BallResourceTest {

    @Inject
    SeatService seatService;

    @BeforeAll
    static void parseDecimalsExactly() {
        RestAssured.config = RestAssured.config()
            .jsonConfig(JsonConfig.jsonConfig().numberReturnType(JsonPathConfig.NumberReturnType.BIG_DECIMAL));
    }

    @BeforeEach
    void reset() {
        given().post("/api/demo/reset").then().statusCode(204);
    }

    private static ValidatableResponse order(Map<String, Object> body) {
        return given().contentType(ContentType.JSON).body(body).post("/api/orders").then();
    }

    private static Map<String, Object> standing(int qty, String email) {
        return Map.of("name", "Testgast", "email", email, "mode", "guest", "type", "standing", "qty", qty,
            "seats", List.of(), "consent", true);
    }

    private static Map<String, Object> seated(List<Map<String, Integer>> seats, String email) {
        return Map.of("name", "Sitzgast", "email", email, "mode", "guest", "type", "seated", "qty", 0,
            "seats", seats, "consent", true);
    }

    private static Map<String, Integer> seat(int hall, int table, int seat) {
        return Map.of("hall", hall, "table", table, "seat", seat);
    }

    private static org.hamcrest.Matcher<BigDecimal> euros(int value) {
        return comparesEqualTo(BigDecimal.valueOf(value));
    }

    private static int standingReserved() {
        return given().get("/api/inventory").path("standingReserved");
    }

    private static int occupiedSeats() {
        return given().get("/api/inventory").<List<?>>path("occupiedSeats").size();
    }

    private static ValidatableResponse login(String email) {
        String mailId = given().contentType(ContentType.JSON).body(Map.of("name", "Test Person", "email", email))
            .post("/api/login-requests").then().statusCode(201).extract().path("id");
        return given().post("/api/login-requests/" + mailId + "/confirm").then().statusCode(200);
    }

    @Test
    void seedDataMatchesPrototype() {
        given().get("/api/admin/orders").then().statusCode(200).body("$", hasSize(18))
            .body("findAll { it.status == 'paid' }.amount.sum()", euros(920))
            .body("findAll { it.status == 'paid' }.qty.sum()", equalTo(24))
            .body("findAll { it.status == 'payment' }.amount.sum()", euros(495))
            .body("findAll { it.status == 'email' }", hasSize(2))
            .body("[0].id", equalTo("DEMO-001"))
            .body("[0].created", equalTo("2026-11-20T10:00:00+01:00"))
            .body("[0].seats", equalTo(List.of(seat(0, 1, 1), seat(0, 1, 2))));
        // 600 - 572 standing and 96 - 84 seats left, as on the prototype's home page.
        given().get("/api/inventory").then()
            .body("standingReserved", equalTo(28))
            .body("standingCapacity", equalTo(600))
            .body("occupiedSeats", hasSize(12))
            .body("halls", equalTo(List.of("Festsaal", "Spiegelsaal", "Gartensaal")))
            .body("tablesPerHall", equalTo(4))
            .body("seatsPerTable", equalTo(8))
            .body("maxPerOrder", equalTo(6))
            .body("prices.standing", euros(35))
            .body("prices.seated", euros(45));
    }

    @Test
    void guestOrderSendsPaymentMailOnlyAfterVerification() {
        String id = order(standing(2, "test@example.invalid")).statusCode(201)
            .body("status", equalTo("email")).body("amount", euros(70)).body("payment", nullValue())
            .extract().path("id");
        given().queryParam("orderId", id).get("/api/mail").then().body("kind", equalTo(List.of("verify")));

        given().post("/api/orders/" + id + "/verify").then().statusCode(200).body("status", equalTo("payment"));
        given().post("/api/orders/" + id + "/verify").then().statusCode(409).body("code", equalTo("ALREADY_PROCESSED"));
        given().queryParam("orderId", id).get("/api/mail").then().body("kind", equalTo(List.of("verify", "payment")));
    }

    @Test
    void confirmationGeneratesPaymentDetails() {
        String id = order(seated(List.of(seat(2, 3, 5), seat(2, 3, 6)), "zahlung@example.invalid"))
            .statusCode(201).extract().path("id");
        String reference = given().post("/api/orders/" + id + "/verify").then().statusCode(200)
            .body("payment.iban", equalTo("AT000000000000000000"))
            .body("payment.bic", equalTo("GIBAATWWXXX"))
            .body("payment.recipient", equalTo("Maturaballkomitee HTL Leonding"))
            .body("payment.amount", euros(90))
            .extract().path("payment.reference");
        assertEquals(true, reference.matches("BALL-2026-\\d{5}"), reference);
        given().get("/api/orders/" + id).then().body("payment.epcQrPayload", equalTo(String.join("\n",
            "BCD", "002", "1", "SCT", "GIBAATWWXXX", "Maturaballkomitee HTL Leonding", "AT000000000000000000",
            "EUR90.00", "", "", reference)));
        given().post("/api/admin/orders/" + id + "/cancel").then().body("payment", nullValue());
    }

    @Test
    void seatConflictIsRejectedAndCancellationReleasesSeats() {
        String id = order(seated(List.of(seat(0, 4, 1), seat(0, 4, 2)), "sitz@example.invalid")).statusCode(201)
            .body("qty", equalTo(2)).body("amount", euros(90)).extract().path("id");
        assertEquals(14, occupiedSeats());

        order(seated(List.of(seat(0, 4, 1)), "konflikt@example.invalid")).statusCode(409)
            .body("code", equalTo("SEAT_TAKEN")).body("seats", equalTo(List.of(seat(0, 4, 1))));
        given().get("/api/admin/orders").then().body("$", hasSize(19));

        given().post("/api/admin/orders/" + id + "/cancel").then().statusCode(200).body("status", equalTo("cancelled"))
            .body("seats", hasSize(2));
        assertEquals(12, occupiedSeats());
        order(seated(List.of(seat(0, 4, 1)), "nachruecker@example.invalid")).statusCode(201);
    }

    @Test
    void expiredSeatReservationsAreReleased() {
        String expired = order(seated(List.of(seat(1, 2, 7)), "spaet@example.invalid")).statusCode(201)
            .extract().path("id");
        String confirmed = order(seated(List.of(seat(1, 2, 8)), "puenktlich@example.invalid")).statusCode(201)
            .extract().path("id");
        given().post("/api/orders/" + confirmed + "/verify").then().statusCode(200);
        assertEquals(14, occupiedSeats());

        // Run the cleanup as if the timeout (15 minutes) had passed.
        assertEquals(1, seatService.releaseExpired(Instant.now().plus(Duration.ofMinutes(16))));
        assertEquals(13, occupiedSeats());
        given().get("/api/orders/" + expired).then().body("status", equalTo("cancelled"));
        given().post("/api/orders/" + expired + "/verify").then().statusCode(409)
            .body("code", equalTo("RESERVATION_EXPIRED"));
        given().get("/api/orders/" + confirmed).then().body("status", equalTo("payment"));
        order(seated(List.of(seat(1, 2, 7)), "neu@example.invalid")).statusCode(201);
    }

    @Test
    void onlyVerifiedOrdersCanBeMarkedPaid() {
        given().post("/api/admin/orders/DEMO-018/payment").then().statusCode(409);
        given().post("/api/admin/orders/DEMO-012/payment").then().statusCode(200).body("status", equalTo("paid"));
        given().post("/api/admin/orders/DEMO-012/payment").then().statusCode(200).body("status", equalTo("paid"));
        given().get("/api/admin/orders").then()
            .body("findAll { it.status == 'paid' }.amount.sum()", euros(1060))
            .body("findAll { it.status == 'payment' }.amount.sum()", euros(355));
    }

    @Test
    void studentOrderRequiresConfirmedDemoLogin() {
        Map<String, Object> student = Map.of("name", "Schüler", "email", "test@students.htl-leonding.ac.at",
            "mode", "student", "type", "standing", "qty", 1, "seats", List.of(), "consent", true);
        order(student).statusCode(403).body("code", equalTo("LOGIN_REQUIRED"));

        given().contentType(ContentType.JSON).body(Map.of("name", "Schüler", "email", "test@example.invalid"))
            .post("/api/login-requests").then().statusCode(400);
        String mailId = given().contentType(ContentType.JSON)
            .body(Map.of("name", "Schüler", "email", "test@students.htl-leonding.ac.at"))
            .post("/api/login-requests").then().statusCode(201).body("used", equalTo(false)).extract().path("id");

        given().post("/api/login-requests/" + mailId + "/confirm").then().statusCode(200)
            .body("email", equalTo("test@students.htl-leonding.ac.at"));
        given().post("/api/login-requests/" + mailId + "/confirm").then().statusCode(409);
        given().queryParam("id", mailId).get("/api/mail").then().body("[0].used", equalTo(true));

        order(student).statusCode(201).body("mode", equalTo("student"));
    }

    @Test
    void loginClassifiesSchoolAddresses() {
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
        String id = order(standing(3, "rest@example.invalid")).statusCode(201).extract().path("id");
        assertEquals(31, standingReserved());
        given().post("/api/orders/" + id + "/verify").then().statusCode(200);
        given().post("/api/admin/orders/" + id + "/payment").then().statusCode(200);
        assertEquals(31, standingReserved());
        given().post("/api/admin/orders/" + id + "/cancel").then().statusCode(200);
        assertEquals(28, standingReserved());
    }

    @Test
    void invalidQuantitiesAndSoldOutStandingAreRejected() {
        order(standing(7, "zuviel@example.invalid")).statusCode(400).body("code", equalTo("INVALID_QUANTITY"));
        order(seated(List.of(seat(0, 5, 1)), "ungueltig@example.invalid")).statusCode(400);
        order(seated(List.of(seat(1, 4, 1), seat(1, 4, 1)), "doppelt@example.invalid")).statusCode(400);
        for (int i = 0; i < 95; i++) {
            order(standing(6, "voll" + i + "@example.invalid")).statusCode(201);
        }
        // 28 + 570 reserved: 2 left.
        order(standing(3, "rest@example.invalid")).statusCode(409).body("code", equalTo("STANDING_UNAVAILABLE"));
        order(standing(2, "rest@example.invalid")).statusCode(201);
    }

    @Test
    void idempotencyKeyPreventsDuplicateOrders() {
        String first = given().contentType(ContentType.JSON).header("Idempotency-Key", "k-1")
            .body(standing(1, "retry@example.invalid")).post("/api/orders").then().statusCode(201).extract().path("id");
        String second = given().contentType(ContentType.JSON).header("Idempotency-Key", "k-1")
            .body(standing(1, "retry@example.invalid")).post("/api/orders").then().extract().path("id");
        assertEquals(first, second);
        assertEquals(29, standingReserved());
    }

    @Test
    void sampleBookingsAreHiddenFromPublicLookups() {
        given().get("/api/orders/DEMO-001").then().statusCode(404);
        given().post("/api/orders/DEMO-018/verify").then().statusCode(404);
        String id = order(standing(1, "mine@example.invalid")).extract().path("id");
        given().queryParam("id", id).queryParam("id", "DEMO-001").get("/api/orders").then()
            .body("id", equalTo(List.of(id)));
    }

    @Test
    void demoResetRestoresSeedData() {
        order(standing(4, "weg@example.invalid")).statusCode(201);
        given().post("/api/admin/orders/DEMO-001/cancel").then().statusCode(200);
        given().post("/api/demo/reset").then().statusCode(204);
        given().get("/api/admin/orders").then().body("$", hasSize(18)).body("[0].status", equalTo("paid"));
        assertEquals(28, standingReserved());
        assertEquals(12, occupiedSeats());
    }
}
