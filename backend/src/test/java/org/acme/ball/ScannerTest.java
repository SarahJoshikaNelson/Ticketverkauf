package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.security.UnauthorizedException;
import io.quarkus.test.common.QuarkusTestResource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.oidc.server.OidcWiremockTestResource;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.enterprise.context.control.ActivateRequestContext;
import jakarta.inject.Inject;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import org.acme.ball.api.ScannerResource;
import org.acme.ball.repository.TicketRepository;
import org.jboss.logmanager.ExtLogRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Door staff: the role {@code ball-scanner} from {@code SCANNER_USERS} (admins have it too). */
@QuarkusTest
@QuarkusTestResource(OidcWiremockTestResource.class)
class ScannerTest {

    @Inject
    TicketRepository tickets;

    @Inject
    ScannerResource scanner;

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
    }

    private static ValidatableResponse get(String path, String token) {
        return (token == null ? given() : given().header("Authorization", "Bearer " + token)).get(path).then();
    }

    private static ValidatableResponse checkIn(String token, String bearer) {
        var request = bearer == null ? given() : given().header("Authorization", "Bearer " + bearer);
        return request.contentType(ContentType.JSON).body(Collections.singletonMap("token", token))
            .post("/api/scanner/check-in").then();
    }

    private static ValidatableResponse scan(String token) {
        return checkIn(token, AdminAuth.token("einlass")).statusCode(200);
    }

    private static Map<String, Object> standing() {
        return Map.of("name", "Testgast", "email", "steh@example.invalid", "mode", "guest", "type", "standing",
            "qty", 2, "tables", List.of(), "consent", true);
    }

    /** Places, confirms and pays an order, so its tickets are issued; returns the booking number. */
    private static String paid(Map<String, Object> body) {
        var order = given().contentType(ContentType.JSON).body(body).post("/api/orders").then().statusCode(201)
            .extract().jsonPath();
        String id = order.getString("id");
        given().queryParam("t", order.getString("accessToken")).post("/api/orders/" + id + "/verify")
            .then().statusCode(200);
        given().header("Authorization", "Bearer " + AdminAuth.adminToken())
            .post("/api/admin/orders/" + id + "/payment").then().statusCode(200);
        return id;
    }

    /** The QR code content of a ticket, read from the database: no API exposes it. */
    private String qrToken(String ticketNumber) {
        return QuarkusTransaction.requiringNew()
            .call(() -> tickets.find("ticketNumber", ticketNumber).firstResult().qrToken);
    }

    @Test
    void scannerListedInScannerUsersIsReportedAsScanner() {
        get("/api/me", AdminAuth.token("einlass")).statusCode(200)
            .body("isScanner", equalTo(true)).body("isAdmin", equalTo(false));
    }

    @Test
    void adminsAreScannersToo() {
        get("/api/me", AdminAuth.adminToken()).statusCode(200)
            .body("isScanner", equalTo(true)).body("isAdmin", equalTo(true));
    }

    @Test
    void otherAccountsAndGuestsAreNoScanners() {
        get("/api/me", AdminAuth.token("if220001")).statusCode(200).body("isScanner", equalTo(false));
        get("/api/me", null).statusCode(200).body("isScanner", equalTo(false));
        // A Keycloak role "ball-scanner" alone grants nothing
        String claimed = AdminAuth.claims("if220001", List.of("ball-scanner"))
            .claim("realm_access", Map.of("roles", List.of("ball-scanner"))).sign();
        get("/api/me", claimed).statusCode(200).body("isScanner", equalTo(false));
        get("/api/scanner", claimed).statusCode(403);
    }

    @Test
    void checkInNeedsScannerRole() {
        checkIn(UUID.randomUUID().toString(), null).statusCode(401);
        checkIn(UUID.randomUUID().toString(), AdminAuth.token("if220001")).statusCode(403);
        checkIn(UUID.randomUUID().toString(), AdminAuth.token("einlass")).statusCode(200);
        checkIn(UUID.randomUUID().toString(), AdminAuth.adminToken()).statusCode(200);
    }

    @Test
    @ActivateRequestContext
    void resourceIsGuardedEvenWithoutTheHttpPolicy() {
        // Called directly, so the path rules of application.properties do not apply
        assertThrows(UnauthorizedException.class, () -> scanner.checkIn(null));
    }

    @Test
    void withoutEmailClaimTheUpnOrUsernameIsMatched() {
        String unknown = UUID.randomUUID().toString();
        checkIn(unknown, AdminAuth.claims("einlass", List.of()).remove("email").sign()).statusCode(200);
        checkIn(unknown, AdminAuth.claims("x", List.of()).remove("email")
            .claim("upn", "Einlass@HTL-Leonding.ac.at").sign()).statusCode(200);
        // A different email wins over a matching username
        checkIn(unknown, AdminAuth.claims("einlass", List.of()).claim("email", "einlass@gmail.com").sign())
            .statusCode(403);
        checkIn(unknown, AdminAuth.claims("if220009", List.of()).remove("email").sign()).statusCode(403);
    }

    @Test
    void everyScanIsLoggedWithTheAccountButWithoutTheQrToken() {
        paid(standing());
        String token = qrToken("CARS-0001");
        List<String> lines = Collections.synchronizedList(new ArrayList<>());
        Handler handler = new Handler() {
            @Override
            public void publish(LogRecord entry) {
                lines.add(((ExtLogRecord) entry).getFormattedMessage());
            }

            @Override
            public void flush() {
            }

            @Override
            public void close() {
            }
        };
        Logger log = Logger.getLogger(ScannerResource.class.getName());
        log.addHandler(handler);
        try {
            scan(token);
            scan(token);
            scan("https://example.com");
        } finally {
            log.removeHandler(handler);
        }
        String sub = UUID.nameUUIDFromBytes("einlass".getBytes()).toString();
        assertEquals(List.of(
            "Einlass-Scan: Ticket CARS-0001, Ergebnis VALID, Konto " + sub,
            "Einlass-Scan: Ticket CARS-0001, Ergebnis ALREADY_USED, Konto " + sub,
            "Einlass-Scan: Ticket null, Ergebnis UNKNOWN, Konto " + sub), lines);
    }

    @Test
    void firstScanIsValidSecondIsAlreadyUsed() {
        paid(standing());
        String token = qrToken("CARS-0001");

        String checkedInAt = scan(token).body("result", equalTo("valid"))
            .body("ticketNumber", equalTo("CARS-0001"))
            .body("category", equalTo("standing"))
            .body("name", equalTo("Testgast"))
            .body("$", not(hasKey("seatLabel")))
            .body("checkedInAt", notNullValue())
            .extract().path("checkedInAt");

        scan(token).body("result", equalTo("already_used"))
            .body("ticketNumber", equalTo("CARS-0001"))
            .body("checkedInAt", equalTo(checkedInAt));
    }

    @Test
    void seatedTicketShowsHallAndTable() {
        paid(Map.of("name", "Sitzgast", "email", "sitz@example.invalid", "mode", "guest", "type", "seated",
            "qty", 0, "tables", List.of(Map.of("hall", 0, "table", 4, "qty", 1)), "consent", true));

        scan(qrToken("CARS-0001")).body("result", equalTo("valid"))
            .body("category", equalTo("seated"))
            .body("seatLabel", equalTo("Bildersaal · Tisch 4"));
    }

    @Test
    void cancelledOrderTicketIsCancelled() {
        String id = paid(standing());
        String used = qrToken("CARS-0001");
        String unused = qrToken("CARS-0002");
        scan(used).body("result", equalTo("valid"));

        given().header("Authorization", "Bearer " + AdminAuth.adminToken())
            .post("/api/admin/orders/" + id + "/cancel").then().statusCode(200).body("status", equalTo("cancelled"));

        scan(unused).body("result", equalTo("cancelled")).body("$", not(hasKey("checkedInAt")));
        scan(used).body("result", equalTo("cancelled"));
    }

    @Test
    void unknownAndGarbageTokens() {
        paid(standing());
        for (String token : Arrays.asList(UUID.randomUUID().toString(), "", null, "https://example.com",
            "x".repeat(5000))) {
            scan(token).body("result", equalTo("unknown")).body("size()", equalTo(1));
        }
    }

    @Test
    void scannerCannotOpenAdminEndpoints() {
        get("/api/admin/orders", AdminAuth.token("einlass")).statusCode(403);
    }
}
