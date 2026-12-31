package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.comparesEqualTo;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The shop is public: a guest without any HTL login sees prices and seats, holds seats and orders
 * regular tickets at 25 €. The login only adds the optional 23 € student ticket; only the admin
 * API needs a valid token. A stale or broken token must not lock a guest out either.
 */
@QuarkusTest
class GuestShopTest {

    private static final String BROKEN_TOKEN = "Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.kaputt";

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
    }

    private static org.hamcrest.Matcher<BigDecimal> euros(double value) {
        return comparesEqualTo(BigDecimal.valueOf(value));
    }

    private static Map<String, Object> guestOrder(String type, int qty, List<Map<String, Integer>> tables) {
        return new HashMap<>(Map.of("name", "Oma Gast", "email", "oma@example.invalid", "mode", "guest",
            "type", type, "qty", qty, "tables", tables, "consent", true, "printed", false));
    }

    private static void guestShopWorks(RequestSpecification spec) {
        given(spec).get("/api/config").then().statusCode(200).body("presaleStatus", equalTo("ACTIVE"));
        given(spec).get("/api/inventory").then().statusCode(200)
            .body("prices.standing", euros(28)).body("prices.standingStudent", euros(26));
        given(spec).get("/api/me").then().statusCode(200)
            .body("authenticated", equalTo(false)).body("canBuyStudentTicket", equalTo(false))
            .body("isAdmin", equalTo(false));

        // Standard tickets: 2 × 25 €
        given(spec).contentType(ContentType.JSON).body(guestOrder("standing", 2, List.of()))
            .post("/api/orders").then().statusCode(201)
            .body("amount", euros(56)).body("studentTickets", equalTo(0)).body("mode", equalTo("guest"));

        // Seat plan: hold, then order the held seat
        String client = "gast0000-0000-4000-8000-000000000001";
        List<Map<String, Integer>> seat = List.of(Map.of("hall", 1, "table", 151, "qty", 1));
        given(spec).contentType(ContentType.JSON).body(Map.of("clientToken", client, "tables", seat))
            .post("/api/seats/hold").then().statusCode(200);
        Map<String, Object> seated = guestOrder("seated", 0, seat);
        seated.remove("type");
        seated.remove("qty");
        seated.put("standingQty", 1);
        seated.put("clientToken", client);
        // Parksaal seat (20 €) on top of one standard ticket (28 €)
        given(spec).contentType(ContentType.JSON).body(seated).post("/api/orders").then().statusCode(201)
            .body("amount", euros(48));
    }

    @Test
    void aGuestWithoutAnyLoginBuysRegularTickets() {
        guestShopWorks(given());
    }

    @Test
    void aStaleOrBrokenTokenMakesTheCallerAGuestInsteadOfLockingTheShop() {
        guestShopWorks(given().header("Authorization", BROKEN_TOKEN));
        given().header("Authorization", BROKEN_TOKEN).get("/api/inventory").then().body("occupiedSeats", hasSize(1));
    }

    @Test
    void aGuestCannotSneakInTheStudentPrice() {
        Map<String, Object> body = guestOrder("standing", 1, List.of());
        body.put("studentTicket", true);
        given().contentType(ContentType.JSON).body(body).post("/api/orders").then().statusCode(401)
            .body("code", equalTo("LOGIN_REQUIRED"));
        given().header("Authorization", BROKEN_TOKEN).contentType(ContentType.JSON).body(body)
            .post("/api/orders").then().statusCode(401);
        // Nothing was booked
        given().get("/api/inventory").then().body("standingReserved", equalTo(0));
    }

    @Test
    void theAdminApiStaysClosedForGuests() {
        given().get("/api/admin/orders").then().statusCode(401);
        given().header("Authorization", BROKEN_TOKEN).get("/api/admin/orders").then().statusCode(401);
        given().post("/api/admin/orders/BALL-00000000/cancel").then().statusCode(401);
    }
}
