package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Credentials set, but the SMTP server cannot be reached: the order is undone and the seats are freed. */
@QuarkusTest
@TestProfile(MailSmtpFailureTest.Profile.class)
class MailSmtpFailureTest {

    public static class Profile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("quarkus.mailer.mock", "false", "quarkus.mailer.host", "127.0.0.1",
                "quarkus.mailer.port", "1", "quarkus.mailer.start-tls", "DISABLED");
        }
    }

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        AdminAuth.authenticate();
    }

    @Test
    void failedConfirmationMailCancelsTheOrderAndReleasesSeats() {
        Map<String, Object> order = Map.of("name", "Gast", "email", "gast@example.invalid", "mode", "guest",
            "type", "seated", "qty", 0, "tables", List.of(Map.of("hall", 0, "table", 2, "qty", 1)), "consent", true);
        given().contentType(ContentType.JSON).header("Idempotency-Key", "k-1").body(order).post("/api/orders").then()
            .statusCode(502).body("code", equalTo("MAIL_FAILED"));
        given().get("/api/admin/orders").then().body("$", hasSize(1)).body("[0].status", equalTo("cancelled"));
        given().get("/api/inventory").then().body("occupiedSeats", hasSize(0));
        // The key was released, so a retry books again instead of returning the cancelled order.
        given().contentType(ContentType.JSON).header("Idempotency-Key", "k-1").body(order).post("/api/orders").then()
            .statusCode(502);
        given().get("/api/admin/orders").then().body("$", hasSize(2));
    }
}
