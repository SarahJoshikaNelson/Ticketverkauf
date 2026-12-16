package org.acme.ball;

import static io.restassured.RestAssured.given;

import io.restassured.RestAssured;
import io.restassured.builder.RequestSpecBuilder;
import io.restassured.http.ContentType;
import java.util.Map;

/** Logs the tests in to the admin API ({@code %test.ball.admin-password}). */
final class AdminAuth {

    static final String PASSWORD = "test-admin-passwort-2026";

    private AdminAuth() {
    }

    static String login() {
        return given().contentType(ContentType.JSON).body(Map.of("password", PASSWORD))
            .post("/api/admin/login").then().statusCode(200).extract().path("token");
    }

    /** Sends a fresh admin token with every following request of the current test. */
    static void authenticate() {
        RestAssured.requestSpecification = null;
        RestAssured.requestSpecification =
            new RequestSpecBuilder().addHeader("Authorization", "Bearer " + login()).build();
    }
}
