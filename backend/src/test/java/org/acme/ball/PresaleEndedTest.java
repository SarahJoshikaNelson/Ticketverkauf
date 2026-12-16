package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** After PRESALE_END: the online presale is closed for new holds and orders. */
@QuarkusTest
@TestProfile(PresaleEndedTest.Profile.class)
class PresaleEndedTest {

    public static class Profile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("ball.presale.start", "2020-01-01", "ball.presale.end", "2020-02-01T00:00:00+01:00");
        }
    }

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
    }

    @Test
    void holdsAndOrdersAreRejectedAfterThePresaleEnded() {
        given().get("/api/config").then().body("presaleStatus", equalTo("ENDED"))
            .body("presaleEnd", equalTo("2020-02-01T00:00:00+01:00"));
        given().contentType(ContentType.JSON)
            .body(Map.of("clientToken", "spaet-000-0000-0000-000000000001", "tables", List.of(Map.of("hall", 0, "table", 2, "qty", 1))))
            .post("/api/seats/hold").then().statusCode(403).body("code", equalTo("PRESALE_ENDED"))
            .body("message", equalTo("Der Online-Vorverkauf ist bereits geschlossen."));
        given().contentType(ContentType.JSON)
            .body(Map.of("name", "Spät", "email", "spaet@example.invalid", "mode", "guest", "type", "standing",
                "qty", 1, "tables", List.of(), "consent", true, "printed", false))
            .post("/api/orders").then().statusCode(403).body("code", equalTo("PRESALE_ENDED"));
    }
}
