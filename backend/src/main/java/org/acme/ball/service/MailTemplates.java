package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.PaymentDto;
import org.acme.ball.dto.TicketDto;
import org.acme.ball.entity.Seat;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.entity.TicketType;

/**
 * The e-mails as compact HTML (inline styles, one 560px column that shrinks on phones) plus a
 * plain-text alternative. QR codes are inline attachments referenced via {@code cid:}, because
 * Gmail and most other clients block {@code data:} images.
 */
@ApplicationScoped
public class MailTemplates {

    public static final String VERIFY_SUBJECT = "Bitte bestätige deine Ticket-Reservierung – Maturaball HTL Leonding";
    public static final String PAYMENT_SUBJECT = "Rechnung & Zahlungsdaten – Maturaball HTL Leonding";
    public static final String TICKETS_SUBJECT = "Deine Eintrittskarten – Maturaball HTL Leonding";
    /** Shown directly below every GiroCode (mail and order page). */
    public static final String GIROCODE_HINT = "Hinweis: Bitte scanne diesen QR-Code direkt über den QR-Scanner in "
        + "deiner Banking-App (z. B. George, Mein ELBA, Bank Austria) – nicht mit der normalen Handykamera.";
    public static final String LOGIN_SUBJECT = "Dein Anmeldelink – Maturaball HTL Leonding";

    private static final String RED = "#6b0f1a";
    private static final String GOLD = "#f5d76e";
    private static final ZoneId VIENNA = ZoneId.of("Europe/Vienna");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy").withZone(VIENNA);
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm").withZone(VIENNA);

    /** An inline image; the HTML references it as {@code cid:<contentId>}. */
    public record InlineImage(String name, byte[] png, String contentId) {
    }

    public record Content(String subject, String html, String text, List<InlineImage> images) {
    }

    private final BallConfig config;
    private final PaymentService payment;
    private final TicketService tickets;
    private final QrCodeService qr;

    public MailTemplates(BallConfig config, PaymentService payment, TicketService tickets, QrCodeService qr) {
        this.config = config;
        this.payment = payment;
        this.tickets = tickets;
        this.qr = qr;
    }

    // ---- Mail 1: confirm the reservation ----------------------------------------------------------

    public Content verification(TicketOrder order) {
        String link = link("order/" + enc(order.code) + "?confirm=1");
        String hold = holdNotice(order);
        String html = p("Hallo " + esc(order.name) + ",")
            + p("danke für deine Reservierung! Bitte bestätige sie mit einem Klick – erst dann ist sie "
                + "verbindlich und du bekommst deine Rechnung.")
            + summary(order)
            + (hold == null ? "" : note(esc(hold)))
            + button(link, "Ja, Reservierung verbindlich bestätigen")
            + fine("Du hast nichts reserviert? Dann ignoriere diese E-Mail einfach.");
        String text = "Hallo " + order.name + ",\n\nbitte bestätige deine Reservierung " + order.code + ":\n"
            + summaryText(order) + (hold == null ? "" : "\n" + hold + "\n")
            + "\nJa, Reservierung verbindlich bestätigen:\n" + link + "\n";
        return new Content(VERIFY_SUBJECT, layout("Reservierung bestätigen", html), text, List.of());
    }

    // ---- Mail 2: invoice and bank transfer ----------------------------------------------------------

    public Content paymentDetails(TicketOrder order) {
        PaymentDto pay = payment.details(order);
        String purpose = pay.purpose();
        String html = p("Hallo " + esc(order.name) + ",")
            + p("deine Reservierung ist jetzt verbindlich. Hier ist deine Rechnung – sobald deine "
                + "Zahlung da ist, schicken wir dir deine digitalen Eintrittskarten per E-Mail.")
            + rows(List.of(
                row("Rechnungsnr.", esc(pay.reference())),
                row("Bestellnummer", esc(order.code)),
                row("Datum", DATE.format(Instant.now()))))
            + summary(order)
            + note("<b>So kannst du bezahlen:</b> Den Gesamtbetrag von <b>" + money(order.amount) + "</b>"
                + (order.printed ? " (inkl. " + money(order.printFee) + " für gedruckte Ballkarten)" : "")
                + " kannst du entweder <b>per Überweisung</b> (oder bequem per GiroCode) oder <b>bar bei unserem "
                + "Ticketverkauf</b> bezahlen. Bei Barzahlung bitte die Bestellnummer " + esc(order.code) + " nennen.")
            + h("Überweisung")
            + rows(List.of(
                row("Empfänger", esc(pay.recipient())),
                row("IBAN", esc(iban(pay.iban()))),
                row("BIC", esc(pay.bic())),
                row("Betrag", "<b>" + money(pay.amount()) + "</b>"),
                row("Verwendungszweck", "<b>" + esc(purpose) + "</b>")))
            + note("<b>Wichtig:</b> Gib im Verwendungszweck deinen vollständigen Namen und deine "
                + "Bestellnummer an: <b>" + esc(purpose) + "</b>. Nur so können wir deine Zahlung zuordnen.")
            + h("GiroCode")
            + "<img src=\"cid:epc@maturaball\" width=\"170\" height=\"170\" alt=\"GiroCode (Zahlungs-QR-Code)\" "
            + "style=\"display:block;margin:0 0 8px\">"
            + "<p style=\"margin:0 0 6px;font-size:13px;color:#555\">Alle Überweisungsdaten sind schon ausgefüllt.</p>"
            + "<p style=\"margin:0;font-size:13px;font-weight:bold;color:" + RED + "\">" + esc(GIROCODE_HINT) + "</p>";
        String text = "Hallo " + order.name + ",\n\nRechnung " + pay.reference() + " · Bestellung " + order.code
            + "\n" + summaryText(order)
            + "\nÜberweisung\nEmpfänger: " + pay.recipient() + "\nIBAN: " + iban(pay.iban()) + "\nBIC: " + pay.bic()
            + "\nBetrag: " + money(pay.amount()) + "\nVerwendungszweck: " + purpose
            + "\n\nWichtig: Gib im Verwendungszweck deinen vollständigen Namen und deine Bestellnummer an."
            + "\n\nDu kannst den Gesamtbetrag" + (order.printed ? " (inkl. gedruckter Ballkarten)" : "")
            + " per Überweisung/GiroCode oder bar bei unserem Ticketverkauf bezahlen.\n\n" + GIROCODE_HINT + "\n";
        return new Content(PAYMENT_SUBJECT + " (" + order.code + ")", layout("Rechnung", html), text,
            List.of(new InlineImage("zahlung.png", qr.png(pay.epcQrPayload()), "epc@maturaball")));
    }

    // ---- Mail 3: tickets --------------------------------------------------------------------------

    public Content tickets(TicketOrder order) {
        List<TicketDto> list = tickets.tickets(order);
        List<InlineImage> images = new ArrayList<>();
        StringBuilder html = new StringBuilder()
            .append(p("Hallo " + esc(order.name) + ","))
            .append(p("deine Zahlung ist eingegangen – danke! Zeig beim Einlass einfach den QR-Code vor "
                + "(am Handy oder ausgedruckt). Jeder Code gilt für eine Person."));
        StringBuilder text = new StringBuilder("Hallo " + order.name + ",\n\ndeine Zahlung ist eingegangen. "
            + "Deine Eintrittskarten:\n");
        for (int i = 0; i < list.size(); i++) {
            TicketDto t = list.get(i);
            String cid = "ticket" + (i + 1) + "@maturaball";
            String where = t.seatLabel() == null ? "Ohne Sitzplatz" : t.seatLabel();
            images.add(new InlineImage(t.id() + ".png", qr.png(TicketService.qrPayload(t.id())), cid));
            html.append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" "
                + "style=\"border:1px solid " + GOLD + ";border-left:6px solid " + RED + ";border-radius:10px;margin:0 0 12px\">"
                + "<tr><td style=\"padding:14px 16px\">"
                + "<div style=\"font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:" + RED + "\">Ticket "
                + (i + 1) + " / " + list.size() + "</div>"
                + "<div style=\"font-size:17px;font-weight:bold;margin:4px 0\">" + esc(order.category.name) + "</div>"
                + "<div style=\"font-size:13px;color:#555\">" + esc(where) + "<br>" + esc(order.name) + "</div>"
                + "<div style=\"font:bold 14px monospace;margin-top:8px\">" + esc(t.id()) + "</div></td>"
                + "<td width=\"120\" style=\"padding:10px\"><img src=\"cid:" + cid + "\" width=\"110\" height=\"110\" "
                + "alt=\"QR-Code " + esc(t.id()) + "\" style=\"display:block\"></td></tr></table>");
            text.append("\n").append(i + 1).append(". ").append(order.category.name).append(" · ").append(where)
                .append(" · Ticket-ID ").append(t.id());
        }
        if (order.printed) {
            html.append(note("<b>Gedruckte Ballkarten:</b> Du hast zusätzlich gedruckte Ballkarten bestellt. "
                + "Du kannst sie bei unserem Ticketverkauf abholen – bitte nenne dort deine Bestellnummer <b>"
                + esc(order.code) + "</b>. Die QR-Codes oben gelten auch ohne gedruckte Karte."));
            text.append("\n\nGedruckte Ballkarten: Abholung bei unserem Ticketverkauf mit Bestellnummer ")
                .append(order.code).append(".");
        }
        html.append(fine("Bitte gib die QR-Codes nicht weiter – jeder kann beim Einlass nur einmal verwendet werden."));
        text.append("\n\nDie QR-Codes findest du in der HTML-Ansicht dieser E-Mail.\n");
        return new Content(TICKETS_SUBJECT, layout("Deine Eintrittskarten", html.toString()), text.toString(), images);
    }

    // ---- Login link -------------------------------------------------------------------------------

    public Content login(String name, String token) {
        String link = link("login/" + enc(token));
        String html = p("Hallo " + esc(name) + ",")
            + p("hier ist dein persönlicher Anmeldelink für den Ticketverkauf. Er funktioniert einmal.")
            + button(link, "Jetzt anmelden")
            + fine("Du hast keine Anmeldung angefordert? Dann ignoriere diese E-Mail einfach.");
        return new Content(LOGIN_SUBJECT, layout("Anmeldung", html),
            "Hallo " + name + ",\n\ndein Anmeldelink für den Ticketverkauf:\n" + link + "\n", List.of());
    }

    // ---- building blocks --------------------------------------------------------------------------

    private String link(String hashPath) {
        return config.mail().publicUrl().replaceAll("/+$", "") + "/#" + hashPath;
    }

    private String holdNotice(TicketOrder order) {
        if (order.type() != TicketType.SEATED || order.seats.isEmpty() || order.seats.getFirst().reservedUntil == null) {
            return null;
        }
        return "Deine Sitzplätze sind bis " + TIME.format(order.seats.getFirst().reservedUntil)
            + " Uhr für dich reserviert. Ohne Bestätigung werden sie danach wieder freigegeben.";
    }

    private static String summary(TicketOrder order) {
        List<String> r = new ArrayList<>();
        r.add(row(order.qty + " × " + esc(order.category.name) + " à " + money(order.category.price),
            money(order.amount.subtract(order.printFee))));
        for (Seat s : order.seats) {
            r.add(row("", "<span style=\"color:#555\">" + esc(TicketService.label(s)) + "</span>"));
        }
        if (order.printed) {
            r.add(row(order.qty + " × gedruckte Ballkarte (zum Abholen)", money(order.printFee)));
        } else {
            r.add(row("<span style=\"color:#888\">Nur digitale Tickets per E-Mail</span>", ""));
        }
        r.add("<tr><td style=\"padding:8px 0 0;border-top:2px solid " + RED + ";font-weight:bold\">Gesamt</td>"
            + "<td align=\"right\" style=\"padding:8px 0 0;border-top:2px solid " + RED + ";font-weight:bold\">"
            + money(order.amount) + (order.printed ? "<br><span style=\"font-weight:normal;font-size:12px;color:#555\">"
            + "inkl. gedruckter Ballkarten</span>" : "") + "</td></tr>");
        return rows(r);
    }

    private static String summaryText(TicketOrder order) {
        StringBuilder t = new StringBuilder(order.qty + " × " + order.category.name + ": "
            + money(order.amount.subtract(order.printFee)) + "\n");
        order.seats.forEach(s -> t.append("  ").append(TicketService.label(s)).append("\n"));
        if (order.printed) {
            t.append(order.qty).append(" × gedruckte Ballkarte (zum Abholen): ").append(money(order.printFee)).append("\n");
        }
        t.append("Gesamt: ").append(money(order.amount)).append(order.printed ? " (inkl. gedruckter Ballkarten)" : "")
            .append("\n");
        return t.toString();
    }

    private static String layout(String title, String body) {
        return "<!doctype html><html lang=\"de\"><head><meta charset=\"utf-8\">"
            + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"></head>"
            + "<body style=\"margin:0;padding:0;background:#f6f1e7\">"
            + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr><td align=\"center\" style=\"padding:16px 8px\">"
            + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;background:#fff;"
            + "border-radius:12px;overflow:hidden;font:15px/1.5 Arial,Helvetica,sans-serif;color:#222\">"
            + "<tr><td style=\"background:" + RED + ";padding:18px 24px;border-bottom:4px solid " + GOLD + "\">"
            + "<div style=\"font-size:11px;letter-spacing:.15em;text-transform:uppercase;color:" + GOLD + "\">Maturaball HTL Leonding</div>"
            + "<div style=\"font-size:21px;font-weight:bold;color:#fff\">" + esc(title) + "</div></td></tr>"
            + "<tr><td style=\"padding:22px 24px\">" + body + "</td></tr>"
            + "<tr><td style=\"padding:12px 24px;background:#faf6ee;font-size:11px;color:#888\">"
            + "Maturaballkomitee der HTL Leonding · automatisch versendet</td></tr>"
            + "</table></td></tr></table></body></html>";
    }

    private static String p(String html) {
        return "<p style=\"margin:0 0 14px\">" + html + "</p>";
    }

    private static String h(String text) {
        return "<div style=\"font-weight:bold;color:" + RED + ";margin:18px 0 6px\">" + esc(text) + "</div>";
    }

    private static String note(String html) {
        return "<div style=\"background:#fdf6d8;border-left:4px solid " + GOLD + ";padding:10px 12px;margin:0 0 16px;"
            + "font-size:14px\">" + html + "</div>";
    }

    private static String fine(String text) {
        return "<p style=\"margin:16px 0 0;font-size:12px;color:#888\">" + esc(text) + "</p>";
    }

    private static String button(String href, String label) {
        return "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:20px 0 8px\">"
            + "<tr><td align=\"center\" style=\"background:" + RED + ";border-radius:8px\">"
            + "<a href=\"" + esc(href) + "\" style=\"display:block;padding:15px 12px;color:" + GOLD + ";font-size:16px;"
            + "font-weight:bold;text-decoration:none\">" + esc(label) + "</a></td></tr></table>"
            + "<p style=\"margin:0;font-size:11px;color:#888;word-break:break-all\">" + esc(href) + "</p>";
    }

    private static String rows(List<String> rows) {
        return "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"font-size:14px;margin:0 0 14px\">"
            + String.join("", rows) + "</table>";
    }

    private static String row(String label, String value) {
        return "<tr><td style=\"padding:3px 10px 3px 0;color:#555;vertical-align:top\">" + label + "</td>"
            + "<td align=\"right\" style=\"padding:3px 0;vertical-align:top\">" + value + "</td></tr>";
    }

    static String money(BigDecimal amount) {
        NumberFormat f = NumberFormat.getNumberInstance(Locale.GERMANY);
        f.setMinimumFractionDigits(2);
        f.setMaximumFractionDigits(2);
        return f.format(amount.setScale(2, RoundingMode.HALF_UP)) + " €";
    }

    private static String iban(String iban) {
        return iban.replace(" ", "").replaceAll("(.{4})(?!$)", "$1 ");
    }

    private static String enc(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }

    static String esc(String s) {
        if (s == null) {
            return "";
        }
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace("\"", "&quot;").replace("'", "&#39;");
    }
}
