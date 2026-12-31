package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.mailer.Mail;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Maturanten presale: sale mode, one-time invite links and the gate on holds and orders. */
@QuarkusTest
class PresaleTokenTest {

    private static final Pattern LINK = Pattern.compile("http://localhost:4200/#tickets\\?presale=([0-9a-f-]{36})");

    @Inject
    MockMailbox mailbox;

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        mailbox.clear();
        AdminAuth.authenticate();
    }

    private static String admin() {
        return "Bearer " + AdminAuth.adminToken();
    }

    private static void setMode(String mode) {
        given().header("Authorization", admin()).contentType(ContentType.JSON).body(Map.of("mode", mode))
            .put("/api/admin/presale/mode").then().statusCode(200).body("mode", equalTo(mode));
    }

    /** Invites one address and returns the token from the e-mailed link. */
    private String invite(String email) throws InterruptedException {
        given().header("Authorization", admin()).contentType(ContentType.JSON).body(Map.of("text", email))
            .post("/api/admin/presale/invite").then().statusCode(200);
        for (int i = 0; i < 50 && mailbox.getMailsSentTo(email).isEmpty(); i++) {
            Thread.sleep(50);
        }
        Mail mail = mailbox.getMailsSentTo(email).getLast();
        Matcher m = LINK.matcher(mail.getText());
        assertTrue(m.find(), "presale link in the mail: " + mail.getText());
        return m.group(1);
    }

    private static Map<String, Object> orderBody(String email, String presaleToken) {
        Map<String, Object> body = new HashMap<>(Map.of("name", "Maturantin", "email", email, "mode", "guest",
            "standingQty", 1, "tables", List.of(), "consent", true, "printed", false));
        if (presaleToken != null) {
            body.put("presaleToken", presaleToken);
        }
        return body;
    }

    private static io.restassured.response.ValidatableResponse order(Map<String, Object> body) {
        return given().header("Authorization", "").contentType(ContentType.JSON).body(body)
            .post("/api/orders").then();
    }

    @Test
    void modeIsReadAndSwitchedByAdminsAndShownInThePublicConfig() {
        given().get("/api/admin/presale/mode").then().statusCode(200).body("mode", equalTo("PUBLIC"));
        given().get("/api/config").then().body("saleMode", equalTo("PUBLIC"));
        setMode("PRESALE");
        given().get("/api/config").then().body("saleMode", equalTo("PRESALE"));
        given().get("/api/admin/presale/mode").then().body("mode", equalTo("PRESALE"));
        given().contentType(ContentType.JSON).body(Map.of("mode", "SOMETIMES"))
            .put("/api/admin/presale/mode").then().statusCode(400).body("code", equalTo("INVALID_MODE"));
    }

    @Test
    void presaleEndpointsAreForAdminsOnly() {
        RestAssured.requestSpecification = null;
        given().get("/api/admin/presale/mode").then().statusCode(401);
        given().get("/api/admin/presale/tokens").then().statusCode(401);
        given().contentType(ContentType.JSON).body(Map.of("text", "x@example.invalid"))
            .post("/api/admin/presale/invite").then().statusCode(401);
        given().header("Authorization", "Bearer " + AdminAuth.token("schueler")).contentType(ContentType.JSON)
            .body(Map.of("mode", "PUBLIC")).put("/api/admin/presale/mode").then().statusCode(403);
    }

    @Test
    void inviteSendsOneLinkPerAddressAndListsTheTokens() throws Exception {
        given().contentType(ContentType.JSON)
            .body(Map.of("text", "Anna@Example.invalid\nben@example.invalid; anna@example.invalid\nkein-mail"))
            .post("/api/admin/presale/invite").then().statusCode(200)
            .body("", hasSize(3))
            .body("find { it.email == 'anna@example.invalid' }.status", equalTo("sent"))
            .body("find { it.email == 'ben@example.invalid' }.status", equalTo("sent"))
            .body("find { it.email == 'kein-mail' }.status", equalTo("invalid"));
        assertEquals(1, mailbox.getMailsSentTo("anna@example.invalid").size());
        assertEquals("Dein exklusiver Presale-Link – Maturaball HTL Leonding",
            mailbox.getMailsSentTo("anna@example.invalid").getFirst().getSubject());

        // Inviting again re-sends the same unused link instead of creating a second one.
        String again = invite("anna@example.invalid");
        given().get("/api/admin/presale/tokens").then().statusCode(200)
            .body("", hasSize(2))
            .body("find { it.email == 'anna@example.invalid' }.token", equalTo(again))
            .body("find { it.email == 'anna@example.invalid' }.status", equalTo("unused"))
            .body("find { it.email == 'anna@example.invalid' }.link",
                equalTo("http://localhost:4200/#tickets?presale=" + again));
    }

    @Test
    void presaleTokenWorksOnceAndIsRejectedOnTheSecondOrder() throws Exception {
        setMode("PRESALE");
        String token = invite("maturantin@example.invalid");
        given().get("/api/presale/validate?token=" + token).then().statusCode(200)
            .body("valid", equalTo(true)).body("email", equalTo("maturantin@example.invalid"));

        order(orderBody("maturantin@example.invalid", null)).statusCode(403)
            .body("code", equalTo("PRESALE_TOKEN_REQUIRED"));
        order(orderBody("maturantin@example.invalid", "00000000-0000-0000-0000-000000000000")).statusCode(403)
            .body("code", equalTo("PRESALE_TOKEN_INVALID"));

        String id = order(orderBody("maturantin@example.invalid", token)).statusCode(201).extract().path("id");

        // Second attempt with the same link: rejected, nothing booked.
        order(orderBody("freund@example.invalid", token)).statusCode(403).body("code", equalTo("PRESALE_TOKEN_USED"));
        given().get("/api/presale/validate?token=" + token).then()
            .body("valid", equalTo(false)).body("used", equalTo(true));
        given().get("/api/admin/presale/tokens").then()
            .body("[0].status", equalTo("used")).body("[0].orderId", equalTo(id)).body("[0].usedAt", notNullValue());
        given().get("/api/admin/orders").then().body("", hasSize(1));
    }

    @Test
    void seatHoldsNeedAValidLinkDuringThePresaleWithoutUsingItUp() throws Exception {
        setMode("PRESALE");
        String token = invite("sitz@example.invalid");
        Map<String, Object> hold = new HashMap<>(Map.of("clientToken", "presale-hold-test",
            "tables", List.of(Map.of("hall", 0, "table", 2, "qty", 1))));
        given().contentType(ContentType.JSON).body(hold).post("/api/seats/hold").then().statusCode(403)
            .body("code", equalTo("PRESALE_TOKEN_REQUIRED"));
        hold.put("presaleToken", token);
        given().contentType(ContentType.JSON).body(hold).post("/api/seats/hold").then().statusCode(200);
        given().get("/api/presale/validate?token=" + token).then().body("valid", equalTo(true));
    }

    @Test
    void comingSoonBlocksEveryoneAndPublicNeedsNoLink() throws Exception {
        String token = invite("frueh@example.invalid");
        setMode("COMING_SOON");
        order(orderBody("frueh@example.invalid", token)).statusCode(403).body("code", equalTo("SALE_NOT_OPEN"));
        setMode("PUBLIC");
        order(orderBody("jeder@example.invalid", null)).statusCode(201).body("status", equalTo("email"));
        // Outside the presale a sent link is not used up.
        given().get("/api/presale/validate?token=" + token).then().body("valid", equalTo(true));
        given().get("/api/presale/validate").then().body("valid", equalTo(false)).body("email", nullValue());
    }

    @Test
    void parallelOrdersWithOneLinkBookOnlyOnce() throws Exception {
        setMode("PRESALE");
        String token = invite("parallel@example.invalid");
        int n = 10;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            Map<String, Object> body = orderBody("parallel" + i + "@example.invalid", token);
            results.add(pool.submit(() -> {
                start.await();
                return order(body).extract().statusCode();
            }));
        }
        start.countDown();
        int created = 0;
        for (Future<Integer> r : results) {
            int status = r.get();
            assertTrue(status == 201 || status == 403 || status == 503, "status " + status);
            created += status == 201 ? 1 : 0;
        }
        pool.shutdown();
        assertEquals(1, created);
        given().get("/api/admin/orders").then().body("", hasSize(1));
    }
}
