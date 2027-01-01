package org.acme.ball;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ExtractableResponse;
import io.restassured.response.Response;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Admin "Werkzeuge": all printed ball cards as one PDF, exactly one ticket per page. */
@QuarkusTest
class PrintedTicketPdfTest {

    private static final String URL = "/api/admin/tickets/printed/pdf";

    @BeforeEach
    void reset() {
        RestAssured.requestSpecification = null;
        given().post("/api/test/reset").then().statusCode(204);
        AdminAuth.authenticate();
    }

    private static Map<String, Object> order(String name, String email, int standing, List<Map<String, Integer>> tables,
                                             boolean printed) {
        Map<String, Object> body = new HashMap<>(Map.of("name", name, "email", email, "mode", "guest",
            "standingQty", standing, "tables", tables, "consent", true, "printed", printed));
        return body;
    }

    private static String place(Map<String, Object> body) {
        return given().contentType(ContentType.JSON).body(body).post("/api/orders").then().statusCode(201)
            .extract().path("id");
    }

    private static String paid(Map<String, Object> body) {
        String id = place(body);
        given().post("/api/orders/" + id + "/verify").then().statusCode(200);
        given().post("/api/admin/orders/" + id + "/payment").then().statusCode(200);
        return id;
    }

    private static String decode(BufferedImage img) throws Exception {
        int[] pixels = img.getRGB(0, 0, img.getWidth(), img.getHeight(), null, 0, img.getWidth());
        var bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(img.getWidth(), img.getHeight(), pixels)));
        return new QRCodeReader().decode(bitmap, Map.of(DecodeHintType.PURE_BARCODE, true)).getText();
    }

    private static BufferedImage qrOnPage(PDPage page) throws Exception {
        for (COSName name : page.getResources().getXObjectNames()) {
            if (page.getResources().getXObject(name) instanceof PDImageXObject image) {
                return image.getImage();
            }
        }
        throw new AssertionError("no QR image on the page");
    }

    @Test
    void onlyAdminsMayDownloadThePdf() {
        RestAssured.requestSpecification = null;
        given().get(URL).then().statusCode(401);
        given().header("Authorization", "Bearer " + AdminAuth.token("schueler")).get(URL).then().statusCode(403);
    }

    @Test
    void withoutPrintedTicketsTheAnswerIsAClean404() {
        // Paid, but digital only
        paid(order("Digital", "digital@example.invalid", 2, List.of(), false));
        given().get(URL).then().statusCode(404).contentType(ContentType.JSON)
            .body("code", equalTo("NO_PRINTED_TICKETS"));
    }

    @Test
    void onePagePerPrintedTicketOfNonCancelledOrdersWithTheSameQrCode() throws Exception {
        // 2 printed standard tickets, with umlauts in the name
        String first = paid(order("Jörg Müßig-Ärger", "joerg@example.invalid", 2, List.of(), true));
        // 1 ticket + 2 seats: 2 cards (the ticket carries seat 1, a seat card carries seat 2)
        String seats = paid(order("Zoë Weiß", "zoe@example.invalid", 1, List.of(Map.of("hall", 0, "table", 4, "qty", 2)),
            true));
        // Not in the PDF: digital only, printed but unpaid (no tickets yet), printed but cancelled
        paid(order("Nur Digital", "digital@example.invalid", 3, List.of(), false));
        place(order("Noch Offen", "offen@example.invalid", 1, List.of(), true));
        String cancelled = paid(order("Storniert", "storno@example.invalid", 2, List.of(), true));
        given().post("/api/admin/orders/" + cancelled + "/cancel").then().statusCode(200);

        ExtractableResponse<Response> res = given().get(URL).then().statusCode(200)
            .contentType("application/pdf")
            .header("Content-Disposition", "attachment; filename=\"gedruckte-tickets.pdf\"")
            .header("X-Ticket-Count", "4")
            .extract();

        List<String> numbers = new ArrayList<>();
        given().get("/api/orders/" + first).then().extract().<List<String>>path("tickets.ticketNumber")
            .forEach(numbers::add);
        given().get("/api/orders/" + seats).then().extract().<List<String>>path("tickets.ticketNumber")
            .forEach(numbers::add);

        try (PDDocument pdf = Loader.loadPDF(res.asByteArray())) {
            assertEquals(4, pdf.getNumberOfPages(), "exactly one page per printed ticket");
            PDFTextStripper text = new PDFTextStripper();
            for (int p = 1; p <= 4; p++) {
                text.setStartPage(p);
                text.setEndPage(p);
                String page = text.getText(pdf);
                assertTrue(page.contains("HTL Leonding Maturaball"), page);
                assertTrue(!page.contains("Storniert") && !page.contains("Nur Digital") && !page.contains("Noch Offen"),
                    page);
            }
            // Ordered by ticket number, like the print shop's cards: 000001 … 000004 (Jörg first, he paid first).
            assertEquals(List.of("000001", "000002", "000003", "000004"), numbers);
            for (int p = 1; p <= 4; p++) {
                text.setStartPage(p);
                text.setEndPage(p);
                assertTrue(text.getText(pdf).contains(numbers.get(p - 1)), "page " + p);
            }

            for (int p = 0; p < 4; p++) {
                text.setStartPage(p + 1);
                text.setEndPage(p + 1);
                String page = text.getText(pdf);
                String number = numbers.stream().filter(page::contains).findFirst()
                    .orElseThrow(() -> new AssertionError("no ticket number on page: " + page));
                String orderId = page.contains(first) ? first : seats;
                if (orderId.equals(first)) {
                    assertTrue(page.contains("Jörg Müßig-Ärger"), "umlauts kept: " + page);
                    assertTrue(page.contains("Standard-Ticket"));
                } else {
                    assertTrue(page.contains("Zoë Weiß"), page);
                    assertTrue(page.contains("Bildersaal · Tisch 4 · Platz"), page);
                }
                // The QR code is identical to the order page's ticket QR (only the random token).
                byte[] png = given().get("/api/orders/" + orderId + "/tickets/" + number + "/qr").then().statusCode(200)
                    .extract().asByteArray();
                assertEquals(decode(ImageIO.read(new ByteArrayInputStream(png))), decode(qrOnPage(pdf.getPage(p))));
            }
            text.setStartPage(1);
            text.setEndPage(4);
            String all = text.getText(pdf);
            assertTrue(all.contains("Sitzplatzkarte (ohne Eintritt)"), "the second seat of Zoë's order");
            assertTrue(numbers.stream().allMatch(all::contains));
        }
    }
}
