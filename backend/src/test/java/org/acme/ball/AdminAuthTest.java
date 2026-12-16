package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import org.acme.ball.service.AdminAuthService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Admin login (JWT), token check on every admin endpoint, refresh, rate limiting and logout. */
@QuarkusTest
class AdminAuthTest {

    @Inject
    AdminAuthService auth;

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
    }

    private static ValidatableResponse login(String password) {
        return given().contentType(ContentType.JSON).body(Map.of("password", password)).post("/api/admin/login").then();
    }

    @Test
    void adminEndpointsRejectMissingOrInvalidTokens() {
        given().get("/api/admin/orders").then().statusCode(401).body("code", equalTo("UNAUTHORIZED"));
        given().post("/api/admin/orders/BALL-00000000/payment").then().statusCode(401);
        given().post("/api/admin/orders/BALL-00000000/cancel").then().statusCode(401);
        // Unknown admin paths, odd spelling and trailing slashes are guarded too, not just existing resources.
        given().get("/api/admin/irgendwas").then().statusCode(401);
        given().get("/api/ADMIN/orders").then().statusCode(401);
        given().get("/api/admin//orders").then().statusCode(401);

        given().header("Authorization", "Bearer kaputt").get("/api/admin/orders").then().statusCode(401);
        String token = AdminAuth.login();
        String forged = token.substring(0, token.lastIndexOf('.') + 1) + "AAAA";
        given().header("Authorization", "Bearer " + forged).get("/api/admin/orders").then().statusCode(401);
        given().header("Authorization", token).get("/api/admin/orders").then().statusCode(401);

        given().header("Authorization", "Bearer " + token).get("/api/admin/orders").then().statusCode(200);
        // Public endpoints stay open.
        given().get("/api/inventory").then().statusCode(200);
    }

    @Test
    void wrongPasswordIsRejected() {
        login("falsch").statusCode(401).body("code", equalTo("WRONG_PASSWORD"));
        login("").statusCode(401);
        given().contentType(ContentType.JSON).body("{}").post("/api/admin/login").then().statusCode(401);
        login(AdminAuth.PASSWORD).statusCode(200).body("token", notNullValue()).body("expiresAt", notNullValue());
    }

    @Test
    void fiveFailuresLockTheClientOutForFiveMinutes() {
        for (int i = 0; i < 4; i++) {
            login("falsch-" + i).statusCode(401);
        }
        login("falsch-4").statusCode(429).body("code", equalTo("TOO_MANY_ATTEMPTS")).header("Retry-After", notNullValue());
        // Locked out: even the right password is refused until the lock expires.
        login(AdminAuth.PASSWORD).statusCode(429);
    }

    private static JsonNode part(String token, int index) throws Exception {
        return new ObjectMapper().readTree(Base64.getUrlDecoder().decode(token.split("\\.")[index]));
    }

    private static String b64(String json) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(json.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    private static ValidatableResponse orders(String token) {
        return given().header("Authorization", "Bearer " + token).get("/api/admin/orders").then();
    }

    @Test
    void loginReturnsAStandardHs256Jwt() throws Exception {
        String token = AdminAuth.login();
        assertEquals(3, token.split("\\.").length);
        JsonNode header = part(token, 0);
        assertEquals("HS256", header.get("alg").asText());
        assertEquals("JWT", header.get("typ").asText());
        JsonNode claims = part(token, 1);
        assertEquals("admin", claims.get("sub").asText());
        assertEquals("ADMIN", claims.get("role").asText());
        assertEquals(30 * 60, claims.get("exp").asLong() - claims.get("iat").asLong());
        assertTrue(claims.get("jti").asText().matches("[0-9a-f-]{36}"));
        assertTrue(claims.has("sid"));
    }

    @Test
    void forgedJwtsAreRejected() throws Exception {
        String token = AdminAuth.login();
        String[] parts = token.split("\\.");
        JsonNode claims = part(token, 1);
        // "alg":"none" without a signature
        orders(b64("{\"alg\":\"none\",\"typ\":\"JWT\"}") + "." + parts[1] + ".").statusCode(401);
        // Payload changed (exp pushed a day ahead), original signature kept
        String longer = claims.toString().replace("\"exp\":" + claims.get("exp").asLong(),
            "\"exp\":" + (claims.get("exp").asLong() + 86_400));
        orders(parts[0] + "." + b64(longer) + "." + parts[2]).statusCode(401);
        orders(token).statusCode(200);
    }

    @Test
    void refreshSwapsAValidTokenForOneWithFreshThirtyMinutes() throws Exception {
        String token = AdminAuth.login();
        given().post("/api/admin/refresh").then().statusCode(401);

        String fresh = given().header("Authorization", "Bearer " + token).post("/api/admin/refresh").then()
            .statusCode(200).body("expiresAt", notNullValue()).extract().path("token");
        JsonNode before = part(token, 1);
        JsonNode after = part(fresh, 1);
        assertNotEquals(before.get("jti").asText(), after.get("jti").asText());
        assertEquals(before.get("sid").asText(), after.get("sid").asText(), "same login session");
        assertTrue(after.get("exp").asLong() >= before.get("exp").asLong());
        orders(fresh).statusCode(200);

        // An expired token cannot be refreshed.
        assertThrows(org.acme.ball.service.ApiException.class,
            () -> auth.refresh(token, Instant.now().plus(Duration.ofMinutes(31))));
    }

    @Test
    void logoutBlacklistsTheWholeSessionIncludingRefreshedTokens() {
        String token = AdminAuth.login();
        String fresh = given().header("Authorization", "Bearer " + token).post("/api/admin/refresh").then()
            .statusCode(200).extract().path("token");
        given().header("Authorization", "Bearer " + fresh).post("/api/admin/logout").then().statusCode(204);
        orders(fresh).statusCode(401);
        orders(token).statusCode(401);
        given().header("Authorization", "Bearer " + token).post("/api/admin/refresh").then().statusCode(401);
        // Another login still works.
        orders(AdminAuth.login()).statusCode(200);
    }

    @Test
    void tokensExpireAfterThirtyMinutes() {
        String token = AdminAuth.login();
        Instant now = Instant.now();
        assertTrue(auth.isValid(token, now.plus(Duration.ofMinutes(29))));
        assertFalse(auth.isValid(token, now.plus(Duration.ofMinutes(31))));
    }

    @Test
    void logoutInvalidatesTheToken() {
        String token = AdminAuth.login();
        given().header("Authorization", "Bearer " + token).post("/api/admin/logout").then().statusCode(204);
        given().header("Authorization", "Bearer " + token).get("/api/admin/orders").then().statusCode(401);
    }
}
