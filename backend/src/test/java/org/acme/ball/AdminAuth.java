package org.acme.ball;

import io.restassured.RestAssured;
import io.restassured.builder.RequestSpecBuilder;
import io.smallrye.jwt.build.Jwt;
import io.smallrye.jwt.build.JwtClaimsBuilder;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Signed access tokens as the HTL Keycloak would issue them, for the mock Keycloak of the tests
 * (OidcWiremockTestResource: issuer {@code https://server.example.com}, its signing key).
 */
final class AdminAuth {

    static final String ISSUER = "https://server.example.com";
    static final String AUDIENCE = "maturaball-ticketverwaltung-backend";
    static final String FRONTEND = "maturaball-ticketverwaltung-frontend";

    private AdminAuth() {
    }

    /** A token with the expected iss/aud/azp; {@code roles} are client roles of the frontend client. */
    static JwtClaimsBuilder claims(String username, List<String> roles) {
        JwtClaimsBuilder b = Jwt.issuer(ISSUER)
            .subject(UUID.nameUUIDFromBytes(username.getBytes()).toString())
            .claim("preferred_username", username)
            .claim("email", username + "@htl-leonding.ac.at")
            .claim("name", "Test " + username)
            .audience(AUDIENCE)
            .claim("azp", FRONTEND)
            .issuedAt(Instant.now())
            .expiresAt(Instant.now().plusSeconds(300));
        if (!roles.isEmpty()) {
            b.claim("resource_access", Map.of(FRONTEND, Map.of("roles", roles)));
        }
        return b;
    }

    static String token(String username, String... roles) {
        return claims(username, List.of(roles)).sign();
    }

    /** Listed in ADMIN_USERS of the test profile (as BallKomitee@HTL-Leonding.ac.at: case-insensitive). */
    static String adminToken() {
        return token("ballkomitee");
    }

    /** Sends an admin token with every following request of the current test. */
    static void authenticate() {
        RestAssured.requestSpecification = null;
        RestAssured.requestSpecification =
            new RequestSpecBuilder().addHeader("Authorization", "Bearer " + adminToken()).build();
    }

    /** Kept for older call sites: an admin token. */
    static String login() {
        return adminToken();
    }
}
