package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.common.http.TestHTTPResource;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import java.net.URI;
import java.net.URL;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.acme.ball.entity.TicketType;
import org.acme.ball.service.SeatService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Real parallel requests against the running server: N threads wait on a {@link CountDownLatch}
 * and then fire at the same moment. Proves that exactly one booking wins a contested seat or the
 * last tickets, that everybody else gets a clean 409, and that nothing deadlocks or fails with 500.
 */
@QuarkusTest
class ConcurrencyTest {

    private static final int THREADS = 10;
    private static final ObjectMapper JSON = new ObjectMapper();

    @TestHTTPResource("/")
    URL base;

    @Inject
    EntityManager em;

    @Inject
    SeatService seatService;

    @Inject
    MockMailbox mailbox;

    private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1)
        .connectTimeout(Duration.ofSeconds(5)).build();
    private String adminToken;

    record Result(int status, JsonNode body) {
        String code() {
            return body.path("code").asText();
        }
    }

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        mailbox.clear();
        adminToken = AdminAuth.login();
    }

    // ---- helpers ------------------------------------------------------------------------------

    private Result post(String path, Object body, String idempotencyKey, boolean admin) throws Exception {
        HttpRequest.Builder req = HttpRequest.newBuilder(URI.create(base.toString().replaceAll("/$", "") + path))
            .timeout(Duration.ofSeconds(30))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body == null ? Map.of() : body)));
        if (idempotencyKey != null) {
            req.header("Idempotency-Key", idempotencyKey);
        }
        if (admin) {
            req.header("Authorization", "Bearer " + adminToken);
        }
        HttpResponse<String> res = http.send(req.build(), HttpResponse.BodyHandlers.ofString());
        return new Result(res.statusCode(), res.body().isBlank() ? JSON.createObjectNode() : JSON.readTree(res.body()));
    }

    /** Runs all tasks at the same instant (start gate) and waits for every result. */
    private static <T> List<T> race(List<Callable<T>> tasks) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(tasks.size());
        try {
            CountDownLatch ready = new CountDownLatch(tasks.size());
            CountDownLatch start = new CountDownLatch(1);
            List<Future<T>> futures = new ArrayList<>();
            for (Callable<T> task : tasks) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await();
                    return task.call();
                }));
            }
            assertTrue(ready.await(10, TimeUnit.SECONDS), "threads ready");
            start.countDown();
            List<T> results = new ArrayList<>();
            for (Future<T> f : futures) {
                // A deadlock would hang here until H2's 10 s lock timeout; finishing well within it is the point.
                results.add(f.get(30, TimeUnit.SECONDS));
            }
            return results;
        } finally {
            pool.shutdownNow();
        }
    }

    private static Map<String, Object> seated(String email, List<Map<String, Integer>> tables) {
        return Map.of("name", "Gast", "email", email, "mode", "guest", "type", "seated", "qty", 0,
            "tables", tables, "consent", true, "printed", false);
    }

    private static Map<String, Object> standing(String email, int qty) {
        return Map.of("name", "Gast", "email", email, "mode", "guest", "type", "standing", "qty", qty,
            "tables", List.of(), "consent", true, "printed", false);
    }

    /** {@code qty} seats at a table; the server assigns the seats. */
    private static Map<String, Integer> table(int hall, int table, int qty) {
        return Map.of("hall", hall, "table", table, "qty", qty);
    }

    private static long count(List<Result> results, int status) {
        return results.stream().filter(r -> r.status() == status).count();
    }

    private static void assertNoServerErrors(List<Result> results) {
        results.forEach(r -> assertTrue(r.status() < 500, "no 5xx, got " + r.status() + " " + r.body()));
    }

    private int adminOrderCount() {
        return given().header("Authorization", "Bearer " + adminToken).get("/api/admin/orders")
            .then().statusCode(200).extract().jsonPath().getList("$").size();
    }

    // ---- tests --------------------------------------------------------------------------------

    @Test
    void tenGuestsRaceForTheSameTableAndExactlyOneWins() throws Exception {
        // Table 5 in the Bildersaal has 4 seats; everyone wants all of them.
        List<Callable<Result>> tasks = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) {
            String email = "platz" + i + "@example.invalid";
            tasks.add(() -> post("/api/orders", seated(email, List.of(table(0, 5, 4))), null, false));
        }
        List<Result> results = race(tasks);

        assertNoServerErrors(results);
        assertEquals(1, count(results, 201), "exactly one booking wins");
        assertEquals(THREADS - 1, count(results, 409));
        results.stream().filter(r -> r.status() == 409).forEach(r -> {
            assertEquals("SEAT_TAKEN", r.code());
            assertEquals(1, r.body().path("tables").size());
            assertEquals(5, r.body().path("tables").get(0).path("table").asInt());
            assertEquals(0, r.body().path("tables").get(0).path("qty").asInt(), "no seat left at the table");
        });
        assertEquals(1, adminOrderCount());
        given().get("/api/inventory").then().body("occupiedSeats", hasSize(4));
    }

    @Test
    void tenBrowsersHoldTheSameTableAndExactlyOneGetsIt() throws Exception {
        List<Callable<Result>> tasks = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) {
            String client = "browser-%02d-0000-0000-000000000000".formatted(i);
            tasks.add(() -> post("/api/seats/hold", Map.of("clientToken", client, "tables", List.of(table(0, 14, 4))),
                null, false));
        }
        List<Result> results = race(tasks);

        assertNoServerErrors(results);
        assertEquals(1, count(results, 200), "exactly one hold wins");
        assertEquals(THREADS - 1, results.stream().filter(r -> "SEAT_TAKEN".equals(r.code())).count());
        given().get("/api/inventory").then().body("occupiedSeats", hasSize(4));
    }

    @Test
    void overlappingTablesPickedInOppositeOrderNeverDeadlock() throws Exception {
        List<Callable<Result>> tasks = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) {
            String email = "paar" + i + "@example.invalid";
            // {Tisch 5, Tisch 14} against {Tisch 14, Tisch 5}, 3 of 4 seats each: only one fits
            List<Map<String, Integer>> pair = i % 2 == 0
                ? List.of(table(0, 5, 3), table(0, 14, 3)) : List.of(table(0, 14, 3), table(0, 5, 3));
            tasks.add(() -> post("/api/orders", seated(email, pair), null, false));
        }
        long started = System.nanoTime();
        List<Result> results = race(tasks);
        long millis = Duration.ofNanos(System.nanoTime() - started).toMillis();

        assertNoServerErrors(results);
        assertEquals(1, count(results, 201));
        assertEquals(THREADS - 1, results.stream().filter(r -> "SEAT_TAKEN".equals(r.code())).count());
        assertTrue(millis < 8_000, "finished in " + millis + " ms, below the 10 s lock timeout (no deadlock wait)");
        given().get("/api/inventory").then().body("occupiedSeats", hasSize(6));
    }

    @Test
    void tenGuestsRaceForTheLastStandardTicketsAndNothingIsOversold() throws Exception {
        // Only 6 standard tickets left.
        QuarkusTransaction.requiringNew().run(() -> em.createQuery(
                "update TicketCategory c set c.quota = 6 where c.type = :type")
            .setParameter("type", TicketType.STANDING).executeUpdate());

        List<Callable<Result>> tasks = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) {
            String email = "rest" + i + "@example.invalid";
            tasks.add(() -> post("/api/orders", standing(email, 6), null, false));
        }
        List<Result> results = race(tasks);

        assertNoServerErrors(results);
        assertEquals(1, count(results, 201), "exactly one order gets the last 6 tickets");
        assertEquals(THREADS - 1, results.stream().filter(r -> "STANDING_UNAVAILABLE".equals(r.code())).count());
        given().get("/api/inventory").then().body("standingReserved", org.hamcrest.Matchers.equalTo(6));
    }

    @Test
    void mixedOrdersRacingSeatOrdersStandingOrdersAndCancelsNeverDeadlockOrOversell() throws Exception {
        // Mixed orders lock STANDING then SEATED; seat orders and cancels lock only SEATED, standing
        // orders only STANDING. Everything at once must finish cleanly with exactly one winner of
        // table 14 (4 seats, everyone wants all of them); the cancelled order sits at another table.
        String toCancel = post("/api/orders", seated("storno@example.invalid", List.of(table(0, 5, 1))), null, false)
            .body().path("id").asText();
        List<Callable<Result>> tasks = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) {
            String email = "mix" + i + "@example.invalid";
            tasks.add(switch (i % 3) {
                case 0 -> () -> post("/api/orders", Map.of("name", "Gast", "email", email, "mode", "guest",
                    "standingQty", 2, "tables", List.of(table(0, 14, 4)), "consent", true, "printed", false), null, false);
                case 1 -> () -> post("/api/orders", seated(email, List.of(table(0, 14, 4))), null, false);
                default -> () -> post("/api/orders", standing(email, 1), null, false);
            });
        }
        tasks.add(() -> post("/api/admin/orders/" + toCancel + "/cancel", null, null, true));
        long start = System.nanoTime();
        List<Result> results = race(tasks);
        long millis = (System.nanoTime() - start) / 1_000_000;

        assertNoServerErrors(results);
        // One order wins table 14; mixed orders that lose it book no standard tickets either.
        long seatWinners = results.subList(0, THREADS).stream()
            .filter(r -> r.status() == 201 && r.body().path("seatedQty").asInt() == 4).count();
        assertEquals(1, seatWinners);
        long standingTickets = results.subList(0, THREADS).stream().filter(r -> r.status() == 201)
            .mapToLong(r -> r.body().path("standingQty").asLong()).sum();
        given().get("/api/inventory").then().body("occupiedSeats", hasSize(4))
            .body("standingReserved", org.hamcrest.Matchers.equalTo((int) standingTickets));
        assertTrue(millis < 8_000, "finished in " + millis + " ms, below the 10 s lock timeout (no deadlock wait)");
    }

    @Test
    void identicalRequestsWithOneIdempotencyKeyBookOnce() throws Exception {
        Map<String, Object> body = seated("doppelklick@example.invalid", List.of(table(2, 200, 2)));
        List<Callable<Result>> tasks = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) {
            tasks.add(() -> post("/api/orders", body, "doppelklick-key-1", false));
        }
        List<Result> results = race(tasks);

        assertNoServerErrors(results);
        assertEquals(THREADS, count(results, 201), "every retry gets the order back");
        assertEquals(1, results.stream().map(r -> r.body().path("id").asText()).distinct().count(), "one order");
        assertEquals(1, adminOrderCount());
        Thread.sleep(300);
        assertEquals(1, mailbox.getMailsSentTo("doppelklick@example.invalid").size(), "one confirmation mail");
    }

    @Test
    void parallelScansOfOneTicketCheckInExactlyOnce() throws Exception {
        Result order = post("/api/orders", standing("einlass@example.invalid", 1), null, false);
        String id = order.body().path("id").asText();
        assertEquals(200, post("/api/orders/" + id + "/verify?t=" + order.body().path("accessToken").asText(),
            null, null, false).status());
        assertEquals(200, post("/api/admin/orders/" + id + "/payment", null, null, true).status());
        String qrToken = QuarkusTransaction.requiringNew().call(() ->
            em.createQuery("select t.qrToken from Ticket t", String.class).getSingleResult());

        List<Callable<Result>> tasks = new ArrayList<>();
        for (int i = 0; i < THREADS; i++) {
            tasks.add(() -> post("/api/scanner/check-in", Map.of("token", qrToken), null, true));
        }
        List<Result> results = race(tasks);

        assertEquals(THREADS, count(results, 200), results.toString());
        assertEquals(1, results.stream().filter(r -> "valid".equals(r.body().path("result").asText())).count(),
            "exactly one scan gets in");
        assertEquals(THREADS - 1,
            results.stream().filter(r -> "already_used".equals(r.body().path("result").asText())).count());
    }

    @Test
    void confirmingCancellingAndExpiringAtTheSameTimeNeverDeadlocks() throws Exception {
        // Six seated orders whose holds are all "expired" for the cleanup running in parallel.
        List<String> ids = new ArrayList<>();
        Map<String, String> tokens = new java.util.HashMap<>();
        for (int i = 0; i < 6; i++) {
            Result r = post("/api/orders", seated("mix" + i + "@example.invalid", List.of(table(0, 2, 1))), null, false);
            assertEquals(201, r.status(), r.body().toString());
            ids.add(r.body().path("id").asText());
            tokens.put(r.body().path("id").asText(), r.body().path("accessToken").asText());
        }
        Instant later = Instant.now().plus(Duration.ofHours(1));
        List<Callable<Result>> tasks = new ArrayList<>();
        for (int i = 0; i < ids.size(); i++) {
            String id = ids.get(i);
            tasks.add(i % 2 == 0
                ? () -> post("/api/orders/" + id + "/verify?t=" + tokens.get(id), null, null, false)
                : () -> post("/api/admin/orders/" + id + "/cancel", null, null, true));
            // The expiry cleanup (scheduler) runs concurrently with every confirmation and cancellation.
            tasks.add(() -> {
                seatService.releaseExpired(later);
                return new Result(200, JSON.createObjectNode());
            });
        }
        List<Result> results = race(tasks);

        assertNoServerErrors(results);
        // A confirmation either won (200) or lost cleanly against the expiry (409 RESERVATION_EXPIRED).
        results.stream().filter(r -> r.status() >= 400).forEach(r -> assertTrue(
            r.code().equals("RESERVATION_EXPIRED"), "unexpected " + r.status() + " " + r.body()));
        for (String id : ids) {
            String status = given().queryParam("t", tokens.get(id)).get("/api/orders/" + id).then().statusCode(200)
                .extract().path("status");
            assertTrue(status.equals("payment") || status.equals("cancelled"), id + " ended " + status);
        }
    }
}
