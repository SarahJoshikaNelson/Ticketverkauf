package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;

import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.Test;

@QuarkusTest
class HealthResourceTest {

    @Test
    void healthReportsOk() {
        given().when()
                .get("/api/health")
                .then()
                .statusCode(200)
                .body("status", is("ok"))
                .body("message", is("Backend läuft"));
    }
}
