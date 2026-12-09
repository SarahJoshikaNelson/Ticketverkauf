package org.acme;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;

import io.quarkus.test.junit.QuarkusTest;
import org.junit.jupiter.api.Test;

@QuarkusTest
class TicketResourceTest {

    @Test
    void getReturnsCount() {
        given().when().get("/api/tickets")
            .then().statusCode(200)
            .body("count", greaterThanOrEqualTo(0));
    }

    @Test
    void bookIncrementsCount() {
        int before = given().when().get("/api/tickets").path("count");
        given().when().post("/api/tickets/book")
            .then().statusCode(200)
            .body("count", org.hamcrest.Matchers.equalTo(before + 1));
    }
}
