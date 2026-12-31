package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.mailer.Mail;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.test.common.QuarkusTestResource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.oidc.server.OidcWiremockTestResource;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * HTL Keycloak login: strict token checks (iss, aud, azp, signature, expiry), admin role, the
 * login state for the frontend and the 23 € student ticket (once per account, priced by the server).
 * Starts the mock Keycloak for all tests.
 */
@QuarkusTest
@QuarkusTestResource(OidcWiremockTestResource.class)
class KeycloakTest {

    @Inject
    MockMailbox mailbox;

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        mailbox.clear();
    }

    private static org.hamcrest.Matcher<BigDecimal> euros(double value) {
        return org.hamcrest.Matchers.comparesEqualTo(BigDecimal.valueOf(value));
    }

    private static ValidatableResponse adminOrders(String token) {
        return (token == null ? given() : given().header("Authorization", "Bearer " + token))
            .get("/api/admin/orders").then();
    }

    private static Map<String, Object> standing(int qty, String mode, boolean discount) {
        Map<String, Object> body = new HashMap<>(Map.of("name", "Schüler Test", "email", "anders@example.invalid",
            "mode", mode, "type", "standing", "qty", qty, "tables", List.of(), "consent", true, "printed", false));
        body.put("studentDiscount", discount);
        return body;
    }

    private static ValidatableResponse order(String token, Map<String, Object> body) {
        var req = given().contentType(ContentType.JSON).body(body);
        return (token == null ? req : req.header("Authorization", "Bearer " + token)).post("/api/orders").then();
    }

    @Test
    void onlyEmailsListedInAdminUsersGetIntoTheAdminPanel() {
        adminOrders(null).statusCode(401);
        // A normal HTL student
        adminOrders(AdminAuth.token("if220001")).statusCode(403);
        // Listed (test ADMIN_USERS: "BallKomitee@HTL-Leonding.ac.at, finanzteam@…"), matched case-insensitively
        adminOrders(AdminAuth.adminToken()).statusCode(200);
        adminOrders(AdminAuth.claims("kassa", List.of()).claim("email", "FINANZTEAM@htl-leonding.ac.at").sign())
            .statusCode(200);
        // A Keycloak role "admin" alone grants nothing
        adminOrders(AdminAuth.token("if220001", "admin")).statusCode(403);
        adminOrders(AdminAuth.claims("if220001", List.of())
            .claim("realm_access", Map.of("roles", List.of("admin", "ball-admin"))).sign()).statusCode(403);
        // Only the e-mail counts, not a matching username
        adminOrders(AdminAuth.claims("ballkomitee", List.of()).claim("email", "jemand@htl-leonding.ac.at").sign())
            .statusCode(403);
        given().header("Authorization", "Bearer " + AdminAuth.token("if220001"))
            .post("/api/admin/orders/BALL-00000000/cancel").then().statusCode(403);
        // Public endpoints stay open
        given().get("/api/inventory").then().statusCode(200);
    }

    @Test
    void withoutEmailClaimTheUpnOrUsernameIsMatched() {
        // No email in the token: preferred_username "finanzteam" = local part of a listed address
        adminOrders(AdminAuth.claims("finanzteam", List.of()).remove("email").sign()).statusCode(200);
        // upn instead of email
        adminOrders(AdminAuth.claims("x", List.of()).remove("email").claim("upn", "FinanzTeam@htl-leonding.ac.at")
            .sign()).statusCode(200);
        // A different email wins over a matching username
        adminOrders(AdminAuth.claims("finanzteam", List.of()).claim("email", "finanzteam@gmail.com").sign())
            .statusCode(403);
        // Unlisted username without email
        adminOrders(AdminAuth.claims("if220009", List.of()).remove("email").sign()).statusCode(403);
    }

    @Test
    void anonymousCallersAreNeverAdmin() {
        given().get("/api/me").then().statusCode(200)
            .body("authenticated", equalTo(false)).body("isAdmin", equalTo(false));
        given().header("Authorization", "Bearer kaputt").get("/api/me").then().statusCode(200)
            .body("authenticated", equalTo(false)).body("isAdmin", equalTo(false));
        // An expired token of a listed admin is not an admin either
        String expired = AdminAuth.claims("ballkomitee", List.of())
            .issuedAt(Instant.now().minusSeconds(3600)).expiresAt(Instant.now().minusSeconds(1800)).sign();
        given().header("Authorization", "Bearer " + expired).get("/api/me").then()
            .body("authenticated", equalTo(false)).body("isAdmin", equalTo(false));
        adminOrders(expired).statusCode(401);
        adminOrders(null).statusCode(401);
        adminOrders(AdminAuth.token("if220001")).statusCode(403);
    }

    @Test
    void tokensWithWrongIssuerAudienceAzpOrSignatureAreRejected() {
        adminOrders(AdminAuth.claims("ballkomitee", List.of()).audience("other-backend").sign()).statusCode(401);
        adminOrders(AdminAuth.claims("ballkomitee", List.of()).claim("azp", "other-frontend").sign()).statusCode(401);
        adminOrders(AdminAuth.claims("ballkomitee", List.of()).issuer("https://evil.example.com").sign()).statusCode(401);
        adminOrders(AdminAuth.claims("ballkomitee", List.of())
            .issuedAt(Instant.now().minusSeconds(3600)).expiresAt(Instant.now().minusSeconds(1800)).sign()).statusCode(401);
        String token = AdminAuth.adminToken();
        adminOrders(token.substring(0, token.lastIndexOf('.') + 1) + "AAAA").statusCode(401);
    }

    @Test
    void meReportsLoginAdminAndStudentDiscount() {
        given().get("/api/me").then().statusCode(200).body("authenticated", equalTo(false))
            .body("canBuyStudentTicket", equalTo(false)).body("isAdmin", equalTo(false));
        given().header("Authorization", "Bearer " + AdminAuth.token("if220001")).get("/api/me").then()
            .body("authenticated", equalTo(true)).body("username", equalTo("if220001"))
            .body("email", equalTo("if220001@htl-leonding.ac.at")).body("isAdmin", equalTo(false))
            .body("canBuyStudentTicket", equalTo(true));
        given().header("Authorization", "Bearer " + AdminAuth.adminToken()).get("/api/me").then()
            .body("isAdmin", equalTo(true));
    }

    @Test
    void oneStudentTicketPerAccountAtTwentySixEurosTheRestAtTwentyEight() throws InterruptedException {
        String anna = AdminAuth.token("if220001");
        // 1 × 26 € + 2 × 28 € = 82 €, priced by the server; the account's e-mail address is used
        String first = order(anna, standing(3, "student", true)).statusCode(201)
            .body("amount", euros(82)).body("studentTickets", equalTo(1))
            .body("standingUnitPrice", euros(28)).body("studentUnitPrice", euros(26))
            .body("email", equalTo("if220001@htl-leonding.ac.at")).body("mode", equalTo("student"))
            .extract().path("id");
        given().header("Authorization", "Bearer " + anna).get("/api/me").then()
            .body("canBuyStudentTicket", equalTo(false));

        // A second discount for the same account is refused; without it the order costs 28 € each
        order(anna, standing(1, "student", true)).statusCode(409).body("code", equalTo("STUDENT_DISCOUNT_USED"));
        order(anna, standing(1, "student", false)).statusCode(201).body("amount", euros(28))
            .body("studentTickets", equalTo(0)).body("studentUnitPrice", nullValue());

        // Another account has its own discount
        order(AdminAuth.token("if220002"), standing(1, "student", true)).statusCode(201).body("amount", euros(26));

        // Cancelling the discounted order frees the discount again
        given().header("Authorization", "Bearer " + AdminAuth.adminToken())
            .post("/api/admin/orders/" + first + "/cancel").then().statusCode(200);
        order(anna, standing(1, "student", true)).statusCode(201).body("amount", euros(26));

        for (int i = 0; i < 50 && mailbox.getMailsSentTo("if220002@htl-leonding.ac.at").isEmpty(); i++) {
            Thread.sleep(50);
        }
        Mail mail = mailbox.getMailsSentTo("if220002@htl-leonding.ac.at").getFirst();
        assertTrue(mail.getHtml().contains("Standard-Ticket (HTL-Schüler)"), "student line in the mail");
        assertTrue(mail.getHtml().contains("26,00 €"));
    }

    @Test
    void theDiscountNeedsALoginAndAStandardTicket() {
        order(null, standing(1, "guest", true)).statusCode(401).body("code", equalTo("LOGIN_REQUIRED"));
        order(null, standing(1, "student", false)).statusCode(401).body("code", equalTo("LOGIN_REQUIRED"));
        Map<String, Object> seated = new HashMap<>(standing(1, "student", true));
        seated.put("type", "seated");
        seated.put("tables", List.of(Map.of("hall", 0, "table", 2, "qty", 1)));
        order(AdminAuth.token("if220003"), seated).statusCode(400).body("code", equalTo("DISCOUNT_NOT_AVAILABLE"));
        // Guests pay the regular price
        order(null, standing(2, "guest", false)).statusCode(201).body("amount", euros(56));
    }

    @Test
    void theDiscountWorksInAMixedOrderForOneStandardTicket() {
        Map<String, Object> mixed = new HashMap<>(standing(0, "student", true));
        mixed.remove("type");
        mixed.remove("qty");
        mixed.put("standingQty", 2);
        mixed.put("tables", List.of(Map.of("hall", 0, "table", 2, "qty", 1)));
        // 1 × 26 (student) + 1 × 28 + 1 × 30 (Bildersaal seat)
        order(AdminAuth.token("if220004"), mixed).statusCode(201).body("amount", euros(84))
            .body("studentTickets", equalTo(1)).body("standingQty", equalTo(2)).body("seatedQty", equalTo(1));
        // Seats only: no standard ticket to discount
        mixed.put("standingQty", 0);
        mixed.put("tables", List.of(Map.of("hall", 0, "table", 2, "qty", 1)));
        order(AdminAuth.token("if220005"), mixed).statusCode(400).body("code", equalTo("DISCOUNT_NOT_AVAILABLE"));
    }

    @Test
    void configTellsTheFrontendWhereToLogIn() {
        given().get("/api/config").then()
            .body("keycloakIssuer", equalTo("https://auth-dev.htl-leonding.ac.at/realms/htl-leonding"))
            .body("keycloakClientId", equalTo("maturaball-ticketverwaltung-frontend"));
    }
}
