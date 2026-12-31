package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.acme.ball.dto.TableSeatsDto;
import org.acme.ball.service.SeatService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Pre-order seat holds ("Weiter" in the seat plan): exclusive per browser session, 10 minutes. */
@QuarkusTest
class SeatHoldTest {

    private static final String ANNA = "anna-0000-0000-0000-000000000001";
    private static final String BEN = "ben-00000-0000-0000-000000000002";

    @Inject
    SeatService seats;

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
    }

    /** {@code qty} seats at a table; the server assigns the seats. */
    private static Map<String, Integer> table(int hall, int table, int qty) {
        return Map.of("hall", hall, "table", table, "qty", qty);
    }

    private static ValidatableResponse hold(String client, List<Map<String, Integer>> tables) {
        return given().contentType(ContentType.JSON).body(Map.of("clientToken", client, "tables", tables))
            .post("/api/seats/hold").then();
    }

    private static List<Object> occupiedFor(String client) {
        return given().header("Client-Token", client).get("/api/inventory").then().statusCode(200)
            .extract().jsonPath().getList("occupiedSeats");
    }

    private static ValidatableResponse order(String client, List<Map<String, Integer>> tables) {
        Map<String, Object> body = new HashMap<>(Map.of("name", "Gast", "email", "gast@example.invalid",
            "mode", "guest", "standingQty", 1, "tables", tables, "consent", true, "printed", false));
        if (client != null) {
            body.put("clientToken", client);
        }
        return given().contentType(ContentType.JSON).body(body).post("/api/orders").then();
    }

    @Test
    void holdBlocksTheSeatsForEveryoneElseForTenMinutes() {
        // Table 5 in the Bildersaal has 4 seats.
        String until = hold(ANNA, List.of(table(0, 5, 3))).statusCode(200)
            .body("tables", equalTo(List.of(table(0, 5, 3)))).body("holdExpiresAt", notNullValue())
            .extract().path("holdExpiresAt");
        Duration left = Duration.between(Instant.now(), OffsetDateTime.parse(until).toInstant());
        assertEquals(10, Math.round(left.toSeconds() / 60.0), "about 10 minutes");

        // Others see them as taken; Anna does not (her own selection stays selectable).
        assertEquals(3, occupiedFor(BEN).size());
        assertEquals(0, occupiedFor(ANNA).size());
        given().get("/api/inventory").then().body("occupiedSeats", hasSize(3));

        // Ben cannot hold or order more than what is left; the 409 says how many are still free.
        hold(BEN, List.of(table(0, 5, 2))).statusCode(409).body("code", equalTo("SEAT_TAKEN"))
            .body("message", equalTo("An mindestens einem Tisch sind inzwischen nicht mehr genug Plätze frei."))
            .body("tables", equalTo(List.of(table(0, 5, 1))));
        order(BEN, List.of(table(0, 5, 2))).statusCode(409).body("code", equalTo("SEAT_TAKEN"));
        order(null, List.of(table(0, 5, 2))).statusCode(409);
        // ...but the last free seat.
        hold(BEN, List.of(table(0, 5, 1))).statusCode(200);
    }

    @Test
    void theHolderGetsHerHeldSeatsAndTheHoldBecomesTheReservation() {
        hold(ANNA, List.of(table(1, 150, 2))).statusCode(200);
        hold(BEN, List.of(table(1, 150, 2))).statusCode(200);
        order(ANNA, List.of(table(1, 150, 2))).statusCode(201).body("qty", equalTo(3)).body("seatedQty", equalTo(2))
            .body("seats.seat", contains(1, 2));
        // Now reserved by the order: taken for everyone, Anna included.
        assertEquals(4, occupiedFor(ANNA).size());
    }

    @Test
    void aNewSelectionReplacesTheOldHoldAndReleaseFreesEverything() {
        hold(ANNA, List.of(table(2, 203, 2))).statusCode(200);
        hold(ANNA, List.of(table(2, 202, 3))).statusCode(200);
        assertEquals(3, occupiedFor(BEN).size(), "the seats at table 203 are released");
        hold(BEN, List.of(table(2, 203, 1))).statusCode(200);

        given().contentType(ContentType.JSON).body(Map.of("clientToken", ANNA)).post("/api/seats/release")
            .then().statusCode(204);
        assertEquals(1, occupiedFor(ANNA).size(), "only Ben's hold is left");
    }

    @Test
    void anExpiredHoldNoLongerBlocks() {
        Instant past = Instant.now().minus(Duration.ofMinutes(11));
        seats.hold(List.of(new TableSeatsDto(0, 5, 4)), ANNA, past);
        assertEquals(0, occupiedFor(BEN).size());
        hold(BEN, List.of(table(0, 5, 4))).statusCode(200);
    }

    @Test
    void invalidHoldRequestsAreRejected() {
        hold("kurz", List.of(table(0, 2, 1))).statusCode(400).body("code", equalTo("INVALID_CLIENT_TOKEN"));
        hold(ANNA, List.of()).statusCode(400);
        hold(ANNA, List.of(table(0, 2, 1), table(0, 2, 1))).statusCode(400);
        hold(ANNA, List.of(table(0, 2, 0))).statusCode(400);
        hold(ANNA, List.of(table(0, 1, 1))).statusCode(400).body("code", equalTo("INVALID_SEATS"));
        // More than 10 seats per order
        hold(ANNA, List.of(table(0, 2, 11))).statusCode(400);
    }
}
