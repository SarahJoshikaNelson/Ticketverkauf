package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.startsWith;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Before PRESALE_START: no seat holds, no orders, the frontend learns when it starts. */
@QuarkusTest
@TestProfile(PresaleNotStartedTest.Profile.class)
class PresaleNotStartedTest {

    public static class Profile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("ball.presale.start", "2099-01-10T18:00");
        }
    }

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
    }

    @Test
    void holdsAndOrdersAreRejectedUntilThePresaleStarts() {
        given().get("/api/config").then().body("presaleStatus", equalTo("NOT_STARTED"))
            .body("presaleStart", equalTo("2099-01-10T18:00:00+01:00"));
        given().contentType(ContentType.JSON)
            .body(Map.of("clientToken", "frueh-000-0000-0000-000000000001", "tables", List.of(Map.of("hall", 0, "table", 2, "qty", 1))))
            .post("/api/seats/hold").then().statusCode(403).body("code", equalTo("PRESALE_NOT_STARTED"))
            .body("message", startsWith("Der Vorverkauf hat noch nicht begonnen. Er startet am 10.01.2099 um 18:00 Uhr"));
        given().contentType(ContentType.JSON)
            .body(Map.of("name", "Früh", "email", "frueh@example.invalid", "mode", "guest", "type", "standing",
                "qty", 1, "tables", List.of(), "consent", true, "printed", false))
            .post("/api/orders").then().statusCode(403).body("code", equalTo("PRESALE_NOT_STARTED"));
    }
}
