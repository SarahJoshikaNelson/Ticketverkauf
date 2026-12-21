package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.mailer.MockMailbox;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ExtractableResponse;
import io.restassured.response.Response;
import jakarta.inject.Inject;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * An order is only visible with its access token (in the e-mail link and the buyer's browser), to
 * the account it was placed with, or to an admin. The booking number alone reveals nothing.
 */
@QuarkusTest
class OrderAccessTest {

    @Inject
    MockMailbox mailbox;

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        mailbox.clear();
    }

    private static ExtractableResponse<Response> place(String token, String mode, String email) {
        Map<String, Object> body = new HashMap<>(Map.of("name", "Käuferin", "email", email, "mode", mode,
            "type", "standing", "qty", 1, "tables", List.of(), "consent", true, "printed", false));
        var req = given().contentType(ContentType.JSON).body(body);
        if (token != null) {
            req = req.header("Authorization", "Bearer " + token);
        }
        return req.post("/api/orders").then().statusCode(201).body("accessToken", notNullValue()).extract();
    }

    @Test
    void theBookingNumberAloneRevealsNothing() throws InterruptedException {
        var guest = place(null, "guest", "gast@example.invalid");
        String id = guest.path("id");
        String token = guest.path("accessToken");

        given().get("/api/orders/" + id).then().statusCode(404);
        given().queryParam("t", "falsch").get("/api/orders/" + id).then().statusCode(404);
        given().get("/api/orders/" + id + "/payment-qr").then().statusCode(404);
        given().post("/api/orders/" + id + "/verify").then().statusCode(404);
        // Another HTL account is not the owner either
        given().header("Authorization", "Bearer " + AdminAuth.token("if229999")).get("/api/orders/" + id)
            .then().statusCode(404);

        given().queryParam("t", token).get("/api/orders/" + id).then().statusCode(200).body("id", equalTo(id));
        // Admins see every order
        given().header("Authorization", "Bearer " + AdminAuth.adminToken()).get("/api/orders/" + id)
            .then().statusCode(200);

        // The confirmation link in the e-mail carries the token, so it keeps working
        for (int i = 0; i < 50 && mailbox.getMailsSentTo("gast@example.invalid").isEmpty(); i++) {
            Thread.sleep(50);
        }
        String html = mailbox.getMailsSentTo("gast@example.invalid").getFirst().getHtml();
        assertTrue(html.contains("#order/" + id + "?confirm=1&amp;t=" + token), "token in the confirmation link");
        given().queryParam("t", token).post("/api/orders/" + id + "/verify").then().statusCode(200);
        given().queryParam("t", token).get("/api/orders/" + id + "/payment-qr").then().statusCode(200);
    }


    @Test
    void myOrdersListsOnlyTheSignedInAccountsOwnOrders() {
        String anna = AdminAuth.token("if220001");
        String ben = AdminAuth.token("if220002");
        String a1 = place(anna, "student", "egal@example.invalid").path("id");
        String a2 = place(anna, "student", "egal@example.invalid").path("id");
        place(ben, "student", "egal@example.invalid");
        // A guest order with Anna's address is not hers in the account view
        place(null, "guest", "if220001@htl-leonding.ac.at");

        given().get("/api/my-orders").then().statusCode(401);
        given().header("Authorization", "Bearer " + anna).get("/api/my-orders").then().statusCode(200)
            .body("id", equalTo(List.of(a2, a1)))
            .body("email", equalTo(List.of("if220001@htl-leonding.ac.at", "if220001@htl-leonding.ac.at")));
        given().header("Authorization", "Bearer " + ben).get("/api/my-orders").then().body("$", hasSize(1));
        // The owner opens her order without a token
        given().header("Authorization", "Bearer " + anna).get("/api/orders/" + a1).then().statusCode(200);
    }

    @Test
    void theAdminPanelStaysClosed() {
        given().get("/api/admin/orders").then().statusCode(401);
        given().header("Authorization", "Bearer " + AdminAuth.token("if220001")).get("/api/admin/orders")
            .then().statusCode(403);
    }
}
