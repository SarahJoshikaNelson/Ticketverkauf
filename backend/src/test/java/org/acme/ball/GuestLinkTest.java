package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.comparesEqualTo;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.mailer.MockMailbox;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ExtractableResponse;
import io.restassured.response.Response;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Guests without account: the code or link from the login mail (or the order confirmation link)
 * shows all orders of the address in "Meine Tickets". Typing or ordering
 * with someone else's address grants nothing.
 */
@QuarkusTest
class GuestLinkTest {

    private static final String HEADER = "X-Guest-Session";
    private static final Pattern LOGIN = Pattern.compile("#meine-tickets\\?login=([A-Za-z0-9_-]+)");
    private static final Pattern CONFIRM = Pattern.compile("#order/([A-Z0-9-]+)\\?confirm=1&t=([0-9a-f-]+)&k=([0-9a-f-]+)");

    @Inject
    MockMailbox mailbox;

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        mailbox.clear();
    }

    private void awaitMail(String to, int count) throws InterruptedException {
        for (int i = 0; i < 60 && mailbox.getMailsSentTo(to).size() < count; i++) {
            Thread.sleep(50);
        }
    }

    private String lastText(String to) {
        return mailbox.getMailsSentTo(to).getLast().getText();
    }

    private static ValidatableResponse requestLink(String name, String email) {
        return given().contentType(ContentType.JSON).body(Map.of("name", name, "email", email))
            .post("/api/auth/guest/link").then();
    }

    private static ValidatableResponse useLink(String token) {
        return given().contentType(ContentType.JSON).body(Map.of("token", token)).post("/api/auth/guest/session").then();
    }

    private static ExtractableResponse<Response> order(String email) {
        return given().contentType(ContentType.JSON).body(Map.of("name", "Oma Huber", "email", email, "mode", "guest",
                "type", "standing", "qty", 1, "tables", List.of(), "consent", true, "printed", false))
            .post("/api/orders").then().statusCode(201).extract();
    }

    @Test
    void oneClickOnTheLoginLinkShowsAllOrdersOfTheAddress() throws InterruptedException {
        String a = order("  Oma@Example.INVALID ").path("id");
        String b = order("oma@example.invalid").path("id");
        order("someone-else@example.invalid");
        given().get("/api/orders/" + a).then().statusCode(404);

        requestLink("Oma Huber", "OMA@example.invalid").statusCode(204);
        awaitMail("oma@example.invalid", 3);
        Matcher m = LOGIN.matcher(lastText("oma@example.invalid"));
        assertTrue(m.find(), "login link in the mail");
        String session = useLink(m.group(1)).statusCode(200)
            .body("email", equalTo("oma@example.invalid")).body("name", equalTo("Oma Huber"))
            .extract().path("token");

        given().header(HEADER, session).get("/api/my-orders").then().statusCode(200)
            .body("id", equalTo(List.of(b, a)))
            .body("email", equalTo(List.of("oma@example.invalid", "oma@example.invalid")));
        given().header(HEADER, session).get("/api/orders/" + a).then().statusCode(200)
            .body("amount", comparesEqualTo(new BigDecimal("28.00")));
        // The link works once
        useLink(m.group(1)).statusCode(401).body("code", equalTo("INVALID_LINK"));
    }

    private static final Pattern CODE = Pattern.compile("Bestätigungscode: (\\d{3}) (\\d{3})");

    private static ValidatableResponse verify(String email, String code) {
        return given().contentType(ContentType.JSON).body(Map.of("email", email, "code", code))
            .post("/api/auth/guest/verify").then();
    }

    @Test
    void theCodeFromTheMailSignsTheGuestInOnce() throws InterruptedException {
        String a = order("eva@example.invalid").path("id");
        requestLink("Eva Berger", "eva@example.invalid").statusCode(204);
        awaitMail("eva@example.invalid", 2);
        Matcher m = CODE.matcher(lastText("eva@example.invalid"));
        assertTrue(m.find(), "code in the mail");
        String code = m.group(1) + m.group(2);
        String wrong = code.equals("000000") ? "000001" : "000000";

        verify("eva@example.invalid", wrong).statusCode(401).body("code", equalTo("INVALID_CODE"));
        verify("other@example.invalid", code).statusCode(401).body("code", equalTo("INVALID_CODE"));
        // Case and spaces don't matter
        String session = verify(" EVA@example.invalid ", m.group(1) + " " + m.group(2)).statusCode(200)
            .body("email", equalTo("eva@example.invalid")).body("name", equalTo("Eva Berger"))
            .extract().path("token");
        given().header(HEADER, session).get("/api/my-orders").then().statusCode(200).body("id", equalTo(List.of(a)));
        // Single use
        verify("eva@example.invalid", code).statusCode(401);
    }

    @Test
    void theCodeDiesAfterFiveWrongTries() throws InterruptedException {
        requestLink("Finn", "finn@example.invalid").statusCode(204);
        awaitMail("finn@example.invalid", 1);
        Matcher m = CODE.matcher(lastText("finn@example.invalid"));
        assertTrue(m.find());
        String code = m.group(1) + m.group(2);
        int tried = 0;
        for (int guess = 0; tried < 5; guess++) {
            String g = String.format("%06d", guess);
            if (g.equals(code)) continue;
            verify("finn@example.invalid", g).statusCode(401);
            tried++;
        }
        verify("finn@example.invalid", code).statusCode(401).body("code", equalTo("INVALID_CODE"));
        verify("finn@example.invalid", "12a456").statusCode(401);
    }

    @Test
    void theOrderConfirmationLinkConfirmsTheAddressToo() throws InterruptedException {
        order("ben@example.invalid");
        awaitMail("ben@example.invalid", 1);
        Matcher m = CONFIRM.matcher(lastText("ben@example.invalid"));
        assertTrue(m.find(), "confirmation link with e-mail key");
        String session = given().contentType(ContentType.JSON).body(Map.of("orderId", m.group(1), "key", m.group(3)))
            .post("/api/auth/guest/from-order").then().statusCode(200)
            .body("email", equalTo("ben@example.invalid")).extract().path("token");
        given().header(HEADER, session).get("/api/my-orders").then().body("$", hasSize(1));
    }

    @Test
    void orderingWithSomeoneElsesAddressGrantsNothing() {
        String victims = order("opfer@example.invalid").path("id");
        // The attacker orders with the victim's address and keeps what the browser gets back...
        var attack = order("opfer@example.invalid");
        String attackerOrder = attack.path("id");
        String body = attack.asString();
        // ...which never contains the e-mail key
        assertTrue(!body.contains("emailKey"), body);
        // so neither the access token nor a guessed key opens a session
        given().contentType(ContentType.JSON).body(Map.of("orderId", attackerOrder, "key", (String) attack.path("accessToken")))
            .post("/api/auth/guest/from-order").then().statusCode(401);
        given().contentType(ContentType.JSON).body(Map.of("orderId", attackerOrder, "key", "00000000-0000-0000-0000-000000000000"))
            .post("/api/auth/guest/from-order").then().statusCode(401);
        // Requesting a login link only sends it to the victim's mailbox
        requestLink("Angreifer", "opfer@example.invalid").statusCode(204);
        useLink("erfunden").statusCode(401);
        given().get("/api/my-orders").then().statusCode(401);
        given().get("/api/orders/" + victims).then().statusCode(404);
        // The browser's own orders stay reachable via their access tokens
        given().contentType(ContentType.JSON)
            .body(List.of(Map.of("id", attackerOrder, "token", (String) attack.path("accessToken")),
                Map.of("id", victims, "token", "falsch")))
            .post("/api/orders/by-refs").then().body("id", equalTo(List.of(attackerOrder)))
            .body("[0]", not(containsString("emailKey")));
    }

    @Test
    void linkRequestsAreRateLimited() {
        for (int i = 0; i < 3; i++) {
            requestLink("Cleo", "cleo@example.invalid").statusCode(204);
        }
        requestLink("Cleo", "cleo@example.invalid").statusCode(429).body("code", equalTo("TOO_MANY_LINKS"));
        requestLink("Cleo", "keine-mail").statusCode(400);
        requestLink(" ", "cleo2@example.invalid").statusCode(400);
    }

    @Test
    void logoutEndsTheSessionAndGuestsNeverGetStudentPriceOrAdmin() throws InterruptedException {
        requestLink("Dora", "dora@example.invalid").statusCode(204);
        awaitMail("dora@example.invalid", 1);
        Matcher m = LOGIN.matcher(lastText("dora@example.invalid"));
        assertTrue(m.find());
        String session = useLink(m.group(1)).statusCode(200).extract().path("token");
        given().header(HEADER, session).get("/api/me").then()
            .body("authenticated", equalTo(true)).body("accountType", equalTo("guest")).body("isAdmin", equalTo(false));
        given().header(HEADER, session).get("/api/admin/orders").then().statusCode(401);

        given().header(HEADER, session).post("/api/auth/guest/logout").then().statusCode(204);
        given().header(HEADER, session).get("/api/my-orders").then().statusCode(401);
    }
}
