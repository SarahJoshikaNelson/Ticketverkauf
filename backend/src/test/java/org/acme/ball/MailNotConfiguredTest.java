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

/** GMAIL_APP_PASSWORD still the placeholder from .env: nothing may be booked, the customer gets a clear error. */
@QuarkusTest
@TestProfile(MailNotConfiguredTest.Profile.class)
class MailNotConfiguredTest {

    public static class Profile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("quarkus.mailer.password", "...");
        }
    }

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        AdminAuth.authenticate();
    }

    @Test
    void ordersAndLoginsAreRejected() {
        given().contentType(ContentType.JSON).body(Map.of("name", "Gast", "email", "gast@example.invalid",
                "mode", "guest", "type", "seated", "qty", 0,
                "tables", List.of(Map.of("hall", 0, "table", 2, "qty", 1)), "consent", true))
            .post("/api/orders").then().statusCode(503).body("code", equalTo("MAIL_NOT_CONFIGURED"));
        given().contentType(ContentType.JSON).body(Map.of("name", "S", "email", "if220123@htl-leonding.ac.at"))
            .post("/api/login-requests").then().statusCode(503).body("code", equalTo("MAIL_NOT_CONFIGURED"));
        given().get("/api/admin/orders").then().body("$", hasSize(0));
        given().get("/api/inventory").then().body("occupiedSeats", hasSize(0));
    }
}
