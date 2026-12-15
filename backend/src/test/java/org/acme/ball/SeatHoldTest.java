package org.acme.ball;

import static io.restassured.RestAssured.given;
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
import org.acme.ball.dto.SeatDto;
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

    private static Map<String, Integer> seat(int hall, int table, int seat) {
        return Map.of("hall", hall, "table", table, "seat", seat);
    }

    private static ValidatableResponse hold(String client, List<Map<String, Integer>> positions) {
        return given().contentType(ContentType.JSON).body(Map.of("clientToken", client, "seats", positions))
            .post("/api/seats/hold").then();
    }

    private static List<Object> occupiedFor(String client) {
        return given().header("Client-Token", client).get("/api/inventory").then().statusCode(200)
            .extract().jsonPath().getList("occupiedSeats");
    }

    private static ValidatableResponse order(String client, List<Map<String, Integer>> positions) {
        Map<String, Object> body = new HashMap<>(Map.of("name", "Gast", "email", "gast@example.invalid",
            "mode", "guest", "type", "seated", "qty", 0, "seats", positions, "consent", true, "printed", false));
        if (client != null) {
            body.put("clientToken", client);
        }
        return given().contentType(ContentType.JSON).body(body).post("/api/orders").then();
    }

    @Test
    void holdBlocksTheSeatsForEveryoneElseForTenMinutes() {
        String until = hold(ANNA, List.of(seat(0, 2, 3), seat(0, 2, 4))).statusCode(200)
            .body("seats", hasSize(2)).body("holdExpiresAt", notNullValue()).extract().path("holdExpiresAt");
        Duration left = Duration.between(Instant.now(), OffsetDateTime.parse(until).toInstant());
        assertEquals(10, Math.round(left.toSeconds() / 60.0), "about 10 minutes");

        // Others see them as taken; Anna does not (her own selection stays selectable).
        assertEquals(2, occupiedFor(BEN).size());
        assertEquals(0, occupiedFor(ANNA).size());
        given().get("/api/inventory").then().body("occupiedSeats", hasSize(2));

        // Ben cannot hold or order an overlapping seat; the 409 names it.
        hold(BEN, List.of(seat(0, 2, 4), seat(0, 2, 5))).statusCode(409).body("code", equalTo("SEAT_TAKEN"))
            .body("message", equalTo("Mindestens ein ausgewählter Platz wurde gerade von jemand anderem reserviert."))
            .body("seats", equalTo(List.of(seat(0, 2, 4))));
        order(BEN, List.of(seat(0, 2, 3))).statusCode(409).body("code", equalTo("SEAT_TAKEN"));
        order(null, List.of(seat(0, 2, 3))).statusCode(409);
        // ...but a free seat next to them.
        hold(BEN, List.of(seat(0, 2, 5))).statusCode(200);
    }

    @Test
    void theHolderOrdersHerSeatsAndTheHoldBecomesTheReservation() {
        hold(ANNA, List.of(seat(1, 1, 1), seat(1, 1, 2))).statusCode(200);
        order(ANNA, List.of(seat(1, 1, 1), seat(1, 1, 2))).statusCode(201).body("qty", equalTo(2));
        // Now reserved by the order: taken for everyone, Anna included.
        assertEquals(2, occupiedFor(ANNA).size());
        hold(ANNA, List.of(seat(1, 1, 1))).statusCode(409);
    }

    @Test
    void aNewSelectionReplacesTheOldHoldAndReleaseFreesEverything() {
        hold(ANNA, List.of(seat(2, 4, 1), seat(2, 4, 2))).statusCode(200);
        hold(ANNA, List.of(seat(2, 4, 2), seat(2, 4, 3))).statusCode(200);
        assertEquals(2, occupiedFor(BEN).size(), "seat 1 released, seats 2 and 3 held");
        hold(BEN, List.of(seat(2, 4, 1))).statusCode(200);

        given().contentType(ContentType.JSON).body(Map.of("clientToken", ANNA)).post("/api/seats/release")
            .then().statusCode(204);
        assertEquals(1, occupiedFor(ANNA).size(), "only Ben's hold on seat 1 is left");
        hold(BEN, List.of(seat(2, 4, 2), seat(2, 4, 3))).statusCode(200);
    }

    @Test
    void anExpiredHoldNoLongerBlocks() {
        Instant past = Instant.now().minus(Duration.ofMinutes(11));
        seats.hold(List.of(new SeatDto(0, 3, 7)), ANNA, past);
        assertEquals(0, occupiedFor(BEN).size());
        hold(BEN, List.of(seat(0, 3, 7))).statusCode(200);
    }

    @Test
    void invalidHoldRequestsAreRejected() {
        hold("kurz", List.of(seat(0, 1, 1))).statusCode(400).body("code", equalTo("INVALID_CLIENT_TOKEN"));
        hold(ANNA, List.of()).statusCode(400);
        hold(ANNA, List.of(seat(0, 1, 1), seat(0, 1, 1))).statusCode(400);
        hold(ANNA, List.of(seat(0, 9, 1))).statusCode(400);
        hold(ANNA, List.of(seat(0, 1, 1), seat(0, 1, 2), seat(0, 1, 3), seat(0, 1, 4), seat(0, 1, 5),
            seat(0, 1, 6), seat(0, 1, 7))).statusCode(400);
    }
}
