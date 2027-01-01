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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.PaymentDto;
import org.acme.ball.entity.PaymentMethod;
import org.acme.ball.entity.Ticket;
import org.acme.ball.entity.SeatLine;
import org.acme.ball.entity.TicketOrder;
import org.acme.ball.entity.VorballOrder;
import org.acme.ball.entity.TicketType;

/**
 * The e-mails as table-based HTML (inline styles; light canvas with white 16px-radius cards, 560px
 * wide, stacking on phones; Gmail, Apple Mail and Outlook) plus a formatted plain-text
 * alternative. QR codes are inline attachments referenced via {@code cid:}, because Gmail and
 * most other clients block {@code data:} images.
 */
@ApplicationScoped
public class MailTemplates {

    public static final String VERIFY_SUBJECT = "Bitte bestätige deine Ticket-Reservierung – Maturaball HTL Leonding";
    public static final String PAYMENT_SUBJECT = "Rechnung & Zahlungsdaten – Maturaball HTL Leonding";
    public static final String TICKETS_SUBJECT = "Deine Eintrittskarten – Maturaball HTL Leonding";
    /** Shown directly below every GiroCode. */
    public static final String GIROCODE_HINT = "In der Banking-App scannen (nicht Handykamera)";
    public static final String GIROCODE_APPS = "z. B. George, Mein ELBA, Bank Austria";

    /** Ball evening facts for the ticket mail. Date and admission are not fixed yet. */
    static final String EVENT_DATE = "Termin folgt";
    static final String EVENT_LOCATION = "Palais Kaufmännischer Verein Linz";
    static final String EVENT_ADMISSION = "Wird bekanntgegeben";

    // Website palette with system font fallbacks for mail clients.
    private static final String CANVAS = "#F5EFF0";
    private static final String LINE = "#E5DADB";
    private static final String SURFACE = "#FBF5F3";
    private static final String INK = "#42191D";
    private static final String BODY = "#493338";
    private static final String MUTED = "#706165";
    private static final String CHIP = "#F5EFF0";
    private static final String RED = "#751016";
    private static final String GOLD = "#F9E076";
    private static final String RED_LINE = "#E5C8CB";
    private static final String FONT =
        "Poppins,'Segoe UI',Helvetica,Arial,sans-serif";
    private static final String NUM = "font-variant-numeric:tabular-nums;";
    private static final String TABLE =
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"";
    private static final String AUTO_TABLE =
        "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"";
    /** Plain-text line width for right-aligned amounts. */
    private static final int TEXT_WIDTH = 56;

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

    // ---- Mail 1: confirm the e-mail address / reservation ------------------------------------------

    public Content verification(TicketOrder order) {
        String link = link("order/" + enc(order.code) + "?confirm=1&t=" + enc(order.accessToken)
            + "&k=" + enc(order.emailKey));
        String cta = "E-Mail-Adresse bestätigen & Tickets reservieren";
        String deadline = confirmDeadline(order);
        String hint = deadline != null ? deadline
            : "Erst nach deiner Bestätigung ist die Reservierung verbindlich.";

        String html = card(h1("Fast geschafft, " + esc(order.name) + ".")
            + p("Bestätige kurz deine E-Mail-Adresse – dann ist deine Reservierung verbindlich und wir "
                + "schicken dir die Zahlungsinformationen.")
            + button(link, cta)
            + muted(esc(hint), "0 0 6px")
            + muted("Alternativ kannst du <a href=\"" + esc(link) + "\" style=\"color:" + MUTED
                + "\">deine Reservierung hier bestätigen</a>.", "0")
            + label("Deine Reservierung · " + esc(order.code))
            + positions(order)
            + surface(deadlineHtml(order), "20px 0 0")
            + muted("Landet unsere Post im Spam-Ordner, markiere sie bitte als „Kein Spam“ – dann kommen Rechnung "
                + "und Tickets sicher an. Du hast nichts reserviert? Dann ignoriere diese E-Mail einfach.",
                "28px 0 0"));

        String text = "Fast geschafft, " + order.name + ".\n\n"
            + "Bestätige kurz deine E-Mail-Adresse – dann ist deine Reservierung verbindlich und wir\n"
            + "schicken dir die Zahlungsinformationen.\n\n"
            + cta + ":\n" + link + "\n\n"
            + hint + "\n\n"
            + section("Deine Reservierung (" + order.code + ")")
            + summaryText(order)
            + "\n" + deadlineText(order) + "\n"
            + "\nDu hast nichts reserviert? Dann ignoriere diese E-Mail einfach.\n"
            + textFooter();
        return new Content(VERIFY_SUBJECT,
            layout("E-Mail-Adresse bestätigen",
                "Ein Klick – dann ist deine Reservierung " + order.code + " verbindlich.", List.of(html)),
            text, List.of());
    }

    // ---- Mail 2: invoice and payment details ---------------------------------------------------------

    public Content paymentDetails(TicketOrder order) {
        PaymentDto pay = payment.details(order);
        String purpose = pay.purpose();
        String total = money(pay.amount());
        String date = DATE.format(Instant.now());

        String html = card(muted("Fälliger Betrag", "0 0 2px")
            + AUTO_TABLE + "><tr>"
            + "<td valign=\"middle\" class=\"hero\" style=\"padding:0 14px 0 0;font:700 36px/1.15 " + FONT
            + ";letter-spacing:-0.025em;color:" + INK + ";" + NUM + "white-space:nowrap\">" + total + "</td>"
            + "<td valign=\"middle\">" + pill("Zahlung offen", "#FFF6E5", "#8A5300", "#F5DDAE") + "</td>"
            + "</tr></table>"
            + muted("Rechnung " + esc(pay.reference()) + " · Bestellung " + esc(order.code) + " · " + date,
                "6px 0 24px")
            + p("Hallo " + esc(order.name) + ", deine Reservierung ist jetzt verbindlich. Bitte überweise den "
                + "Betrag bis <b style=\"color:" + INK + "\">" + DATE.format(payment.dueAt(order)) + "</b> – oder zahle bar "
                + "bei unserem Ticketverkauf. "
                + "Sobald die Zahlung da ist, bekommst du deine Tickets per E-Mail.")
            + label("Positionen")
            + positions(order)
            + label("Überweisung")
            + paymentCard(pay, purpose)
            + surface(deadlineHtml(order), "16px 0 0")
            + muted("Bei Barzahlung bitte die Bestellnummer <b style=\"color:"
                + BODY + "\">" + esc(order.code) + "</b> nennen. Nur mit dem richtigen Verwendungszweck können wir "
                + "deine Zahlung zuordnen.", "16px 0 0"));

        String printedNote = order.printed ? " (inkl. " + money(order.printFee) + " für gedruckte Ballkarten)" : "";
        String text = "Fälliger Betrag: " + total + " · Zahlung offen\n"
            + "Rechnung " + pay.reference() + " · Bestellung " + order.code + " · " + date + "\n\n"
            + "Hallo " + order.name + ", deine Reservierung ist jetzt verbindlich. Bitte überweise den Betrag\n"
            + "bis " + DATE.format(payment.dueAt(order)) + " – oder zahle bar bei unserem Ticketverkauf.\n\n"
            + deadlineText(order) + "\n\n"
            + section("Positionen")
            + summaryText(order)
            + "\n" + section("Überweisung")
            + kvText("Empfänger", pay.recipient())
            + kvText("IBAN", iban(pay.iban()))
            + kvText("BIC", pay.bic())
            + kvText("Betrag", total + printedNote)
            + kvText("Verwendungszweck", purpose)
            + "\nBitte gib den Verwendungszweck genau so an – nur so können wir deine Zahlung zuordnen.\n"
            + "Bei Barzahlung bitte die Bestellnummer " + order.code + " nennen.\n\n"
            + "GiroCode: siehe HTML-Ansicht dieser E-Mail. " + GIROCODE_HINT + ", " + GIROCODE_APPS + ".\n"
            + textFooter();
        return new Content(PAYMENT_SUBJECT + " (" + order.code + ")",
            layout("Rechnung & Zahlung",
                total + " fällig · Bestellung " + order.code + " – alle Zahlungsdaten im Überblick.", List.of(html)),
            text, List.of(new InlineImage("zahlung.png", qr.png(pay.epcQrPayload()), "epc@maturaball")));
    }

    // ---- Mail 3: payment confirmation and tickets ----------------------------------------------------

    public Content tickets(TicketOrder order) {
        List<Ticket> list = tickets.issued(order);
        List<InlineImage> images = new ArrayList<>();
        int n = list.size();
        // Committee tickets are free: no "payment received" wording.
        boolean committee = order.paymentMethod == PaymentMethod.COMMITTEE;
        String here = "Hier " + (n == 1 ? "ist dein Ticket" : "sind deine " + n + " Tickets");
        String received = committee
            ? "Als Teil des Ballkomitees bekommst du " + (n == 1 ? "dein Ticket" : "deine Tickets") + " gratis – danke "
                + "für deinen Einsatz! "
            : null;

        StringBuilder intro = new StringBuilder()
            .append(AUTO_TABLE).append("><tr><td>")
            .append(committee ? pill("Komitee", "#ECF8EF", "#1E6B34", "#CDEBD5")
                : pill("Bezahlt", "#ECF8EF", "#1E6B34", "#CDEBD5")).append("</td></tr></table>")
            .append("<div style=\"height:14px\"></div>")
            .append(h1("Du bist dabei, " + esc(order.name) + "."))
            .append(p((committee ? esc(received) + here
                : "Deine Zahlung über <b style=\"color:" + INK + ";" + NUM + "\">" + money(order.amount)
                    + "</b> ist eingegangen – danke! " + here)
                + ". Zeig beim Einlass einfach den QR-Code vor, am Handy oder ausgedruckt."))
            .append(muted("Bestellung " + esc(order.code) + " · " + esc(ticketSummary(order)), "0"));
        if (order.printed) {
            intro.append(surface("<b style=\"color:" + INK + "\">Gedruckte Ballkarten:</b> Du kannst sie bei "
                + "unserem Ticketverkauf abholen – nenne dort deine Bestellnummer <b style=\"color:" + INK + "\">"
                + esc(order.code) + "</b>. Die QR-Codes gelten auch ohne gedruckte Karte.", "20px 0 0"));
        }

        List<String> cards = new ArrayList<>();
        cards.add(card(intro.toString()));

        StringBuilder text = new StringBuilder("Du bist dabei, " + order.name + ".\n\n"
            + (committee ? received + "\n" : "Deine Zahlung über " + money(order.amount) + " ist eingegangen – danke! ")
            + "Zeig beim Einlass\n"
            + "einfach den QR-Code vor (die QR-Codes findest du in der HTML-Ansicht dieser E-Mail).\n\n")
            .append(kvText("Bestellnummer", order.code))
            .append(kvText("Tickets", ticketSummary(order)));
        if (order.printed) {
            text.append("\nGedruckte Ballkarten: Abholung bei unserem Ticketverkauf mit Bestellnummer ")
                .append(order.code).append(".\n");
        }
        text.append("\n").append(section("Deine Tickets"));

        for (int i = 0; i < n; i++) {
            Ticket t = list.get(i);
            String cid = "ticket" + (i + 1) + "@maturaball";
            images.add(new InlineImage(t.ticketNumber + ".png", qr.png(TicketService.qrPayload(t)), cid));
            String category = categoryName(t.category);
            cards.add(ticketCard(t, i + 1, n, category, order.name, cid));
            text.append("Ticket ").append(i + 1).append(" / ").append(n).append("\n")
                .append(kvText("  Ticket-Nr.", t.ticketNumber))
                .append(kvText("  Kategorie", category))
                .append(kvText("  Name", order.name))
                .append(kvText("  Sitzplatz", seatText(t)));
            if (t.printedTicket) {
                text.append("  ").append(printedText(t)).append("\n");
            }
            text.append("\n");
        }
        text.append(section("Für den Ballabend"))
            .append(kvText("Datum", EVENT_DATE))
            .append(kvText("Ort", EVENT_LOCATION))
            .append(kvText("Einlass", EVENT_ADMISSION))
            .append("\n- Jeder QR-Code ist nur einmal gültig – bitte nicht weitergeben.\n")
            .append("- Bitte bring einen Lichtbildausweis mit.\n")
            .append(textFooter());

        return new Content(TICKETS_SUBJECT,
            layout("Deine Ball-Tickets",
                (committee ? "Komitee-Ticket – hier " : "Zahlung eingegangen – hier ")
                    + (n == 1 ? "ist dein Ticket" : "sind deine " + n + " Tickets") + " mit QR-Code.", cards),
            text.toString(), images);
    }

    // ---- Guest login: code + link ("Meine Tickets") ------------------------------------------------

    public static final String GUEST_LINK_SUBJECT = "Dein Bestätigungscode – Maturaball HTL Leonding";

    public Content guestLoginLink(String name, String token, String code) {
        String link = link("meine-tickets?login=" + enc(token));
        String spaced = code.substring(0, 3) + " " + code.substring(3);
        String codeBox = TABLE + " bgcolor=\"" + SURFACE + "\" style=\"margin:8px 0 20px;background:" + SURFACE + ";"
            + "border-radius:12px;border-collapse:separate\"><tr><td align=\"center\" style=\"padding:20px 18px\">"
            + "<div style=\"font:500 12px/1.4 " + FONT + ";color:" + MUTED + "\">Dein Bestätigungscode</div>"
            + "<div style=\"margin-top:6px;font:700 34px/1.2 " + FONT + ";letter-spacing:.18em;color:" + INK + ";"
            + NUM + "\">" + esc(spaced) + "</div></td></tr></table>";
        String html = card(h1("Hallo " + esc(name) + ".")
            + p("Gib diesen Code im Login-Fenster ein, um deinen Gastzugang zu aktivieren. Danach siehst du unter "
                + "„Meine Tickets“ alle Bestellungen und Tickets zu deiner E-Mail-Adresse.")
            + codeBox
            + muted("Oder ohne Code direkt öffnen:", "0")
            + button(link, "Meine Tickets öffnen")
            + muted("Code und Button gelten 30 Minuten und funktionieren einmal. Du hast das nicht angefordert? "
                + "Dann ignoriere diese E-Mail einfach – ohne den Code sieht niemand deine Tickets.", "0"));
        String text = "Hallo " + name + ".\n\nDein Bestätigungscode: " + spaced + "\n\n"
            + "Gib ihn im Login-Fenster ein, um deinen Gastzugang zu aktivieren. Oder öffne direkt Meine Tickets:\n"
            + link + "\n\n"
            + "Code und Link gelten 30 Minuten und funktionieren einmal. Du hast das nicht angefordert? Dann ignoriere "
            + "diese E-Mail.\n"
            + textFooter();
        return new Content(GUEST_LINK_SUBJECT,
            layout("Dein Bestätigungscode", "Dein Code: " + spaced + " – gültig 30 Minuten.", List.of(html)),
            text, List.of());
    }

    // ---- Vorball am Empire (separate event, physical cards only) ---------------------------------

    public static final String VORBALL_VERIFY_SUBJECT = "Bitte bestätige deine Vorball-Reservierung – Vorball im Empire";
    public static final String VORBALL_ORDER_SUBJECT = "Deine Vorball-Reservierung – Vorball im Empire";
    public static final String VORBALL_PAID_SUBJECT = "Zahlung erhalten – Karte abholbereit an der HTL (Vorball)";
    /** The rule every Vorball mail repeats. */
    public static final String VORBALL_PICKUP_NOTE = "Physische Karte – Abholung an der HTL Leonding. "
        + "Kein digitales Ticket / kein QR-Code.";

    private String vorballDay() {
        var d = config.vorball().date();
        return "%02d.%02d.".formatted(d.getDayOfMonth(), d.getMonthValue());
    }

    /** "VORBALL · 27.02. · EMPIRE", so the mail is never mistaken for the Maturaball. */
    private String vorballBadge() {
        return AUTO_TABLE + "><tr><td style=\"background:#FFF6E5;border:1px solid #F5DDAE;"
            + "border-radius:999px;padding:5px 12px;font:600 11px/1.2 " + FONT + ";letter-spacing:.06em;color:#8A5300"
            + "\">VORBALL · " + esc(vorballDay()) + " · " + esc(config.vorball().venue().toUpperCase(Locale.GERMAN))
            + "</td></tr></table>";
    }

    private String vorballPickupBox() {
        return surface("<b style=\"color:" + INK + "\">Keine digitalen Tickets.</b> Die Karten für den Vorball sind "
            + "physische Karten: Nach Zahlungseingang holst du sie direkt bei uns an der <b style=\"color:" + INK
            + "\">HTL Leonding</b> ab. Es gibt kein digitales Ticket und keinen QR-Code.", "20px 0 0");
    }

    private static String vorballPositions(VorballOrder o) {
        StringBuilder rows = new StringBuilder();
        if (o.quantityEvent > 0) {
            rows.append(item(o.quantityEvent + " × " + VorballService.EVENT_NAME, "à " + money(o.unitPriceEvent)
                + " · physische Karte", "", money(o.unitPriceEvent.multiply(BigDecimal.valueOf(o.quantityEvent)))));
        }
        if (o.quantitySeason > 0) {
            rows.append(item(o.quantitySeason + " × " + VorballService.SEASON_NAME, "à " + money(o.unitPriceSeason)
                + " · 1× Eintritt während der Saison · physische Karte", "",
                money(o.unitPriceSeason.multiply(BigDecimal.valueOf(o.quantitySeason)))));
        }
        rows.append("<tr><td valign=\"top\" style=\"padding:14px 16px 0 0;border-top:1px solid " + LINE + ";font:600 15px/1.4 "
            + FONT + ";color:" + INK + "\">Gesamt</td><td align=\"right\" valign=\"top\" style=\"padding:14px 0 0;"
            + "border-top:1px solid " + LINE + ";font:700 17px/1.4 " + FONT + ";color:" + INK + ";" + NUM
            + "white-space:nowrap\">" + money(o.totalAmount) + "</td></tr>");
        return TABLE + ">" + rows + "</table>";
    }

    private static String vorballPositionsText(VorballOrder o) {
        StringBuilder t = new StringBuilder();
        if (o.quantityEvent > 0) {
            t.append(line(o.quantityEvent + " × " + VorballService.EVENT_NAME + " à " + money(o.unitPriceEvent),
                money(o.unitPriceEvent.multiply(BigDecimal.valueOf(o.quantityEvent)))));
        }
        if (o.quantitySeason > 0) {
            t.append(line(o.quantitySeason + " × " + VorballService.SEASON_NAME + " à " + money(o.unitPriceSeason),
                money(o.unitPriceSeason.multiply(BigDecimal.valueOf(o.quantitySeason)))));
        }
        t.append("-".repeat(TEXT_WIDTH)).append("\n").append(line("Gesamt", money(o.totalAmount)));
        return t.toString();
    }

    /** The confirmation link of Vorball mail 1: {@code <public url>/#vorball?confirm=<ref>&t=<token>}. */
    public String vorballConfirmLink(VorballOrder o) {
        return link("vorball?confirm=" + enc(o.referenceCode) + "&t=" + enc(o.accessToken));
    }

    /** Vorball mail 1: confirm the e-mail address (only then the payment details follow). */
    public Content vorballVerification(VorballOrder o) {
        String link = vorballConfirmLink(o);
        String cta = "E-Mail-Adresse bestätigen & Karten reservieren";
        int minutes = config.vorball().confirmMinutes();
        String until = TIME.format(o.createdAt.plus(java.time.Duration.ofMinutes(minutes)));
        String hint = "Bitte bestätige innerhalb von " + minutes + " Minuten (bis " + until + " Uhr) – sonst wird "
            + "die Reservierung automatisch storniert und die Karten sind wieder frei.";
        String event = "Vorball am " + vorballDay() + " im " + config.vorball().venue();
        String html = card(vorballBadge()
            + h1("Fast geschafft, " + esc(o.firstName) + ".")
            + p("Bestätige kurz deine E-Mail-Adresse – dann ist deine Reservierung für den <b style=\"color:" + INK
                + "\">" + esc(event) + "</b> verbindlich und wir schicken dir die Zahlungsinformationen. "
                + "Achtung: Das ist der <b style=\"color:" + INK + "\">Vorball</b> – nicht der Maturaball.")
            + button(link, cta)
            + muted(esc(hint), "0 0 6px")
            + muted("Alternativ kannst du <a href=\"" + esc(link) + "\" style=\"color:" + MUTED
                + "\">deine Reservierung hier bestätigen</a>.", "0")
            + label("Deine Reservierung · " + esc(o.referenceCode))
            + vorballPositions(o)
            + vorballPickupBox()
            + muted("Du hast nichts reserviert? Dann ignoriere diese E-Mail einfach.", "28px 0 0"));
        String text = "Fast geschafft, " + o.firstName + ".\n\n"
            + "Bestätige kurz deine E-Mail-Adresse – dann ist deine Reservierung für den " + event + "\n"
            + "verbindlich und wir schicken dir die Zahlungsinformationen.\n"
            + "Achtung: Das ist der VORBALL – nicht der Maturaball.\n\n"
            + cta + ":\n" + link + "\n\n"
            + hint + "\n\n"
            + section("Deine Reservierung (" + o.referenceCode + ")")
            + vorballPositionsText(o)
            + "\n" + VORBALL_PICKUP_NOTE + "\n"
            + "\nDu hast nichts reserviert? Dann ignoriere diese E-Mail einfach.\n"
            + textFooter();
        return new Content(VORBALL_VERIFY_SUBJECT + " (" + o.referenceCode + ")",
            layout("E-Mail-Adresse bestätigen", "Ein Klick – dann ist deine Vorball-Reservierung " + o.referenceCode
                + " verbindlich.", List.of(html)),
            text, List.of());
    }

    /** Vorball mail 2 (after the confirmation): payment details (with GiroCode) and deadline, pickup rule. */
    public Content vorballConfirmation(VorballOrder o) {
        String venue = config.vorball().venue();
        String purpose = VorballService.purpose(o);
        PaymentDto pay = payment.details(o.totalAmount, o.referenceCode, purpose);
        String due = DATE.format(payment.dueAt(o.createdAt));
        String total = money(o.totalAmount);
        String event = "Vorball am " + vorballDay() + " im " + venue;
        String html = card(vorballBadge()
            + h1("Danke, " + esc(o.firstName) + ".")
            + p("Deine E-Mail-Adresse ist bestätigt – deine Reservierung für den <b style=\"color:" + INK + "\">"
                + esc(event) + "</b> ist verbindlich. "
                + "Achtung: Das ist der <b style=\"color:" + INK + "\">Vorball</b> – nicht der Maturaball.")
            + muted("Reservierung " + esc(o.referenceCode), "0 0 6px")
            + label("Deine Karten")
            + vorballPositions(o)
            + label("Überweisung")
            + p("Bitte überweise <b style=\"color:" + INK + "\">" + total + "</b> bis <b style=\"color:" + INK + "\">"
                + due + "</b> (" + payment.deadlineDays() + " Tage). Nicht rechtzeitig bezahlte Reservierungen werden "
                + "automatisch storniert.")
            + paymentCard(pay, purpose)
            + vorballPickupBox()
            + muted("Sobald deine Zahlung da ist, bekommst du eine E-Mail – dann kannst du deine Karten an der HTL "
                + "abholen. Bitte bring deine Reservierungsnummer mit.", "20px 0 0"));
        String text = "Danke, " + o.firstName + ".\n\n"
            + "Deine E-Mail-Adresse ist bestätigt – deine Reservierung für den " + event + " ist verbindlich.\n"
            + "Achtung: Das ist der VORBALL – nicht der Maturaball.\n\n"
            + "Reservierung: " + o.referenceCode + "\n\n"
            + section("Deine Karten")
            + vorballPositionsText(o)
            + "\n" + section("Überweisung")
            + "Bitte überweise " + total + " bis " + due + " (" + payment.deadlineDays() + " Tage). Nicht rechtzeitig\n"
            + "bezahlte Reservierungen werden automatisch storniert.\n\n"
            + kvText("Empfänger", pay.recipient())
            + kvText("IBAN", iban(pay.iban()))
            + kvText("BIC", pay.bic())
            + kvText("Betrag", total)
            + kvText("Verwendungszweck", purpose)
            + "\n" + VORBALL_PICKUP_NOTE + "\n"
            + "Nach Zahlungseingang holst du deine physischen Karten direkt bei uns an der HTL Leonding ab.\n"
            + textFooter();
        return new Content(VORBALL_ORDER_SUBJECT + " (" + o.referenceCode + ")",
            layout("Vorball-Reservierung", total + " bis " + due + " überweisen · " + event, List.of(html)),
            text, List.of(new InlineImage("zahlung.png", qr.png(pay.epcQrPayload()), "epc@maturaball")));
    }

    /** Vorball mail 3: payment received, cards ready for pickup at HTL. */
    public Content vorballPaid(VorballOrder o) {
        String event = "Vorball am " + vorballDay() + " im " + config.vorball().venue();
        String html = card(vorballBadge()
            + h1("Zahlung erhalten.")
            + p("Hallo " + esc(o.firstName) + ", deine Zahlung von <b style=\"color:" + INK + "\">"
                + money(o.totalAmount) + "</b> für den <b style=\"color:" + INK + "\">" + esc(event) + "</b> ist "
                + "eingegangen. Deine Karten liegen jetzt <b style=\"color:" + INK + "\">abholbereit an der HTL "
                + "Leonding</b>.")
            + muted("Reservierung " + esc(o.referenceCode), "0 0 6px")
            + label("Abzuholen")
            + vorballPositions(o)
            + vorballPickupBox()
            + muted("Bitte nenne bei der Abholung deinen Namen und die Reservierungsnummer " + esc(o.referenceCode)
                + ".", "20px 0 0"));
        String text = "Zahlung erhalten.\n\n"
            + "Hallo " + o.firstName + ", deine Zahlung von " + money(o.totalAmount) + " für den " + event + "\n"
            + "ist eingegangen. Deine Karten liegen jetzt abholbereit an der HTL Leonding.\n\n"
            + "Reservierung: " + o.referenceCode + "\n\n"
            + section("Abzuholen")
            + vorballPositionsText(o)
            + "\n" + VORBALL_PICKUP_NOTE + "\n"
            + "Bitte nenne bei der Abholung deinen Namen und die Reservierungsnummer.\n"
            + textFooter();
        return new Content(VORBALL_PAID_SUBJECT + " (" + o.referenceCode + ")",
            layout("Zahlung erhalten", "Deine Vorball-Karten sind abholbereit an der HTL Leonding.", List.of(html)),
            text, List.of());
    }

    // ---- Presale invite (Maturantinnen und Maturanten) ---------------------------------------------

    public static final String PRESALE_SUBJECT = "Dein exklusiver Presale-Link – Maturaball HTL Leonding";

    /** The shop with the presale token: {@code <public url>/#tickets?presale=<token>}. */
    public String presaleLink(String token) {
        return link("tickets?presale=" + enc(token));
    }

    public Content presaleInvite(String token) {
        String link = presaleLink(token);
        String html = card(h1("Dein Presale ist da.")
            + p("Als Maturantin oder Maturant kannst du dir deine Tickets und Sitzplätze für den Maturaball "
                + "schon jetzt sichern – bevor der allgemeine Verkauf startet.")
            + button(link, "Jetzt Tickets sichern")
            + muted("Der Link ist persönlich und gilt für <b>eine</b> Bestellung (bis zu " + config.maxPerOrder()
                + " Tickets). Bitte nicht weitergeben.", "0 0 6px")
            + muted("Button funktioniert nicht? <a href=\"" + esc(link) + "\" style=\"color:" + MUTED
                + ";word-break:break-all\">" + esc(link) + "</a>", "0"));
        String text = "Dein Presale ist da.\n\n"
            + "Als Maturantin oder Maturant kannst du dir deine Tickets und Sitzplätze für den Maturaball\n"
            + "schon jetzt sichern – bevor der allgemeine Verkauf startet.\n\n"
            + "Jetzt Tickets sichern:\n" + link + "\n\n"
            + "Der Link ist persönlich und gilt für eine Bestellung (bis zu " + config.maxPerOrder()
            + " Tickets). Bitte nicht weitergeben.\n"
            + textFooter();
        return new Content(PRESALE_SUBJECT,
            layout("Dein Presale-Link", "Sichere dir deine Maturaball-Tickets vor allen anderen.", List.of(html)),
            text, List.of());
    }

    // ---- content helpers --------------------------------------------------------------------------

    static final String STANDING_NAME = "Standard-Ticket";
    static final String SEATED_NAME = "Sitzplatz";

    static String categoryName(TicketType type) {
        // A SEATED ticket is a seat card for a seat beyond the order's standard tickets (no admission).
        return type == TicketType.SEATED ? "Sitzplatzkarte (ohne Eintritt)" : STANDING_NAME;
    }

    /** {@code 2 × Standard-Ticket + 3 × Sitzplatz} (only the kinds the order has). */
    static String ticketSummary(TicketOrder order) {
        List<String> parts = new ArrayList<>();
        if (order.standingQty > 0) {
            parts.add(order.standingQty + " × " + STANDING_NAME);
        }
        if (order.seatedQty > 0) {
            parts.add(order.seatedQty + " × " + SEATED_NAME);
        }
        return String.join(" + ", parts);
    }

    private String link(String hashPath) {
        return config.mail().publicUrl().replaceAll("/+$", "") + "/#" + hashPath;
    }

    /** Only seat reservations expire; standard tickets are held until they are cancelled. */
    private String confirmDeadline(TicketOrder order) {
        if (!order.hasSeats() || order.seats.isEmpty() || order.seats.getFirst().reservedUntil == null) {
            return null;
        }
        return "Deine Plätze sind " + config.reservation().timeoutMinutes() + " Minuten für dich reserviert (bis "
            + TIME.format(order.seats.getFirst().reservedUntil) + " Uhr). Ohne Bestätigung verfällt die "
            + "Reservierung danach automatisch.";
    }

    /** The order's seats as one line per table: {@code Bildersaal · Tisch 4 · 2 Plätze}. */
    private static List<String> seatsPerTable(TicketOrder order) {
        Map<String, Integer> perTable = new LinkedHashMap<>();
        order.seats.forEach(s -> perTable.merge(TicketService.label(s), 1, Integer::sum));
        return perTable.entrySet().stream()
            .map(e -> e.getKey() + " · " + e.getValue() + (e.getValue() == 1 ? " Platz" : " Plätze"))
            .toList();
    }

    /** Compact line items with seat chips and a total row; amounts right-aligned. */
    private String positions(TicketOrder order) {
        StringBuilder chips = new StringBuilder();
        seatsPerTable(order).forEach(line -> chips.append(chip(esc(line))));
        List<String> rows = new ArrayList<>();
        int regular = order.standingQty - order.studentTickets;
        if (order.studentTickets > 0) {
            rows.add(item(order.studentTickets + " × " + STANDING_NAME + " (HTL-Schüler)",
                "à " + money(order.studentUnitPrice), "",
                money(order.studentUnitPrice.multiply(BigDecimal.valueOf(order.studentTickets)))));
        }
        if (regular > 0) {
            rows.add(item(regular + " × " + STANDING_NAME, "à " + money(order.standingUnitPrice), "",
                money(order.standingUnitPrice.multiply(BigDecimal.valueOf(regular)))));
        }
        for (int i = 0; i < order.seatLines.size(); i++) {
            SeatLine l = order.seatLines.get(i);
            rows.add(item(l.qty + " × " + SEATED_NAME + " " + esc(l.hallName), "à " + money(l.unitPrice)
                + " · Aufpreis zum Ticket", i == order.seatLines.size() - 1 ? chips.toString() : "", money(l.total())));
        }
        if (order.printed) {
            rows.add(item("Gedruckte Ballkarten", order.cards() + " × " + money(config.printedTicketFee())
                + " · zum Abholen", "", money(order.printFee)));
        }
        rows.add("<tr><td valign=\"top\" style=\"padding:14px 16px 0 0;border-top:1px solid " + LINE + ";font:600 15px/1.4 "
            + FONT + ";color:" + INK + "\">Gesamt"
            + (order.printed ? "<div style=\"font:400 12px/1.5 " + FONT + ";color:" + MUTED
                + "\">inkl. gedruckter Ballkarten</div>" : "")
            + "</td><td align=\"right\" valign=\"top\" style=\"padding:14px 0 0;border-top:1px solid " + LINE
            + ";font:700 17px/1.4 " + FONT + ";color:" + INK + ";" + NUM + "white-space:nowrap\">"
            + money(order.amount) + "</td></tr>");
        return TABLE + ">" + String.join("", rows) + "</table>";
    }

    private String summaryText(TicketOrder order) {
        StringBuilder t = new StringBuilder();
        int regular = order.standingQty - order.studentTickets;
        if (order.studentTickets > 0) {
            t.append(line(order.studentTickets + " × " + STANDING_NAME + " (HTL-Schüler) à "
                + money(order.studentUnitPrice), money(order.studentUnitPrice.multiply(BigDecimal.valueOf(order.studentTickets)))));
        }
        if (regular > 0) {
            t.append(line(regular + " × " + STANDING_NAME + " à " + money(order.standingUnitPrice),
                money(order.standingUnitPrice.multiply(BigDecimal.valueOf(regular)))));
        }
        for (SeatLine l : order.seatLines) {
            t.append(line(l.qty + " × " + SEATED_NAME + " " + l.hallName + " à " + money(l.unitPrice), money(l.total())));
        }
        if (order.seatedQty > 0) {
            seatsPerTable(order).forEach(line -> t.append("    ").append(line).append("\n"));
        }
        if (order.printed) {
            t.append(line("Gedruckte Ballkarten (" + order.cards() + " × " + money(config.printedTicketFee()) + ")",
                money(order.printFee)));
        }
        t.append("-".repeat(TEXT_WIDTH)).append("\n");
        t.append(line("Gesamt" + (order.printed ? " (inkl. gedruckter Ballkarten)" : ""), money(order.amount)));
        return t.toString();
    }

    /** Payment card: bank fields on the left, GiroCode in a white box on the right (stacks on phones). */
    private static String paymentCard(PaymentDto pay, String purpose) {
        String fields = field("Empfänger", esc(pay.recipient()))
            + field("IBAN", "<span style=\"letter-spacing:.02em\">" + esc(iban(pay.iban()))
                + "</span>")
            + field("BIC", esc(pay.bic()))
            + "<div style=\"font:500 12px/1.4 " + FONT + ";color:" + MUTED + "\">Verwendungszweck</div>"
            + AUTO_TABLE + " style=\"margin:6px 0 0\"><tr><td bgcolor=\"#FFFFFF\" style=\"background:#FFFFFF;"
            + "border:1px solid " + RED_LINE + ";border-radius:8px;padding:8px 12px;font:700 15px/1.4 " + FONT
            + ";color:" + RED + ";" + NUM + "\">" + esc(purpose) + "</td></tr></table>"
            + "<div style=\"margin:6px 0 0;font:400 12px/1.4 " + FONT + ";color:" + MUTED + "\">Bitte genau so "
            + "angeben.</div>";
        String qrBox = AUTO_TABLE + " align=\"center\"><tr><td bgcolor=\"#FFFFFF\" style=\"background:#FFFFFF;"
            + "border:1px solid " + LINE + ";border-radius:12px;padding:10px\">"
            + "<img src=\"cid:epc@maturaball\" width=\"148\" height=\"148\" alt=\"GiroCode (Zahlungs-QR-Code)\" "
            + "style=\"display:block;width:148px;height:148px\"></td></tr></table>"
            + "<div style=\"margin:10px 0 0;font:600 12px/1.4 " + FONT + ";color:" + INK + ";text-align:center\">"
            + esc(GIROCODE_HINT) + "</div>"
            + "<div style=\"margin:2px 0 0;font:400 11px/1.4 " + FONT + ";color:" + MUTED + ";text-align:center\">"
            + esc(GIROCODE_APPS) + "</div>";
        return TABLE + " bgcolor=\"" + SURFACE + "\" style=\"background:" + SURFACE + ";border-radius:12px;"
            + "border-collapse:separate\"><tr><td style=\"padding:20px\">"
            + TABLE + "><tr>"
            + "<td class=\"col\" valign=\"top\" style=\"padding:0 20px 0 0\">" + fields + "</td>"
            + "<td class=\"col qr\" width=\"170\" valign=\"top\" align=\"center\">" + qrBox + "</td>"
            + "</tr></table></td></tr></table>";
    }

    /**
     * One boarding-pass style ticket: header and large QR on white, a perforation (dashed line with
     * side notches cut out of the card), then the ticket data and the ball-evening facts.
     */
    private static String ticketCard(Ticket t, int n, int of, String category, String name, String cid) {
        String top = TABLE + "><tr>"
            + "<td style=\"font:600 11px/1.4 " + FONT + ";letter-spacing:.08em;text-transform:uppercase;color:"
            + RED + "\">Maturaball 2027</td>"
            + "<td align=\"right\" style=\"font:500 12px/1.4 " + FONT + ";color:" + MUTED + ";" + NUM + "\">Ticket "
            + n + " / " + of + "</td></tr></table>"
            + "<div style=\"margin:10px 0 2px;font:700 22px/1.25 " + FONT + ";letter-spacing:-0.025em;color:" + INK
            + "\">" + esc(category) + "</div>"
            + "<div style=\"font:400 14px/1.5 " + FONT + ";color:" + MUTED + "\">" + esc(name) + "</div>"
            + TABLE + " style=\"margin:20px 0 4px\"><tr><td align=\"center\" bgcolor=\"#FFFFFF\" "
            + "style=\"background:#FFFFFF;padding:8px\"><img src=\"cid:" + cid + "\" width=\"220\" height=\"220\" "
            + "alt=\"QR-Code für Ticket " + esc(t.ticketNumber) + "\" style=\"display:block;margin:0 auto;width:220px;"
            + "height:220px;background:#FFFFFF\"></td></tr></table>";

        String details = "<div style=\"font:500 12px/1.4 " + FONT + ";color:" + MUTED + "\">Ticket-Nr.</div>"
            + "<div style=\"margin:2px 0 16px;font:700 18px/1.3 " + FONT + ";letter-spacing:.02em;color:" + INK + ";"
            + NUM + "\">" + esc(t.ticketNumber) + "</div>"
            + TABLE + "><tr>"
            + "<td width=\"50%\" valign=\"top\" style=\"padding:0 12px 14px 0\">"
            + field("Sitzplatz", esc(seatText(t))) + "</td>"
            + "<td width=\"50%\" valign=\"top\" style=\"padding:0 0 14px\">" + field("Datum", esc(EVENT_DATE))
            + "</td></tr><tr>"
            + "<td width=\"50%\" valign=\"top\" style=\"padding:0 12px 0 0\">" + field("Ort", esc(EVENT_LOCATION))
            + "</td>"
            + "<td width=\"50%\" valign=\"top\">" + field("Einlass", esc(EVENT_ADMISSION)) + "</td>"
            + "</tr></table>"
            + (t.printedTicket ? "<div style=\"margin:4px 0 0\">" + chip(esc(printedText(t))) + "</div>" : "")
            + "<div style=\"margin:16px 0 0;padding:14px 0 0;border-top:1px solid " + LINE + ";font:400 12px/1.6 "
            + FONT + ";color:" + MUTED + "\">Bitte Lichtbildausweis mitbringen · QR-Code ist nur einmal gültig – "
            + "bitte nicht weitergeben.</div>";

        String notch = "<div style=\"width:11px;height:22px;background:" + CANVAS + ";border:1px solid " + LINE
            + ";font-size:0;line-height:0;";
        return TABLE + " style=\"border-collapse:separate\"><tr>"
            + "<td colspan=\"3\" class=\"tpx\" bgcolor=\"#FFFFFF\" style=\"background:#FFFFFF;border:1px solid " + LINE
            + ";border-bottom:0;border-radius:16px 16px 0 0;padding:28px 32px 12px\">" + top + "</td></tr>"
            // Perforation: half-circle notches in the canvas colour on both edges, dashed line between.
            + "<tr><td width=\"12\" bgcolor=\"#FFFFFF\" style=\"background:#FFFFFF;font-size:0;line-height:0\">"
            + notch + "border-left:0;border-radius:0 12px 12px 0\">&nbsp;</div></td>"
            + "<td valign=\"middle\" bgcolor=\"#FFFFFF\" style=\"background:#FFFFFF;padding:0 8px\">"
            + "<div style=\"border-top:2px dashed " + LINE + ";height:0;font-size:0;line-height:0\">&nbsp;</div></td>"
            + "<td width=\"12\" bgcolor=\"#FFFFFF\" style=\"background:#FFFFFF;font-size:0;line-height:0\">"
            + notch + "border-right:0;border-radius:12px 0 0 12px\">&nbsp;</div></td></tr>"
            + "<tr><td colspan=\"3\" class=\"tpx\" bgcolor=\"#FFFFFF\" style=\"background:#FFFFFF;border:1px solid "
            + LINE + ";border-top:0;border-radius:0 0 16px 16px;padding:20px 32px 26px\">" + details + "</td></tr>"
            + "</table>";
    }

    private static String seatText(Ticket t) {
        return t.seat == null ? "Ohne fixen Sitzplatz" : TicketService.label(t.seat);
    }

    /** Digital ticket and printed ball card share one identity: one admission. */
    private static String printedText(Ticket t) {
        return "Inkl. gedruckter Ballkarte (Ticket-Nr. " + t.ticketNumber + ")";
    }

    // ---- HTML building blocks ---------------------------------------------------------------------

    /** Payment deadline sentence with the concrete due date (mail 1 and 2). */
    private String deadlineText(TicketOrder order) {
        return "Zahlungsfrist für Überweisungen: " + payment.deadlineDays() + " Tage ab Reservierung (fällig bis "
            + DATE.format(payment.dueAt(order)) + "). Nicht rechtzeitig bezahlte Reservierungen werden "
            + "automatisch storniert.";
    }

    private String deadlineHtml(TicketOrder order) {
        return "<b style=\"color:" + INK + "\">Zahlungsfrist für Überweisungen: " + payment.deadlineDays()
            + " Tage ab Reservierung</b> – fällig bis <b style=\"color:" + INK + ";" + NUM + "\">"
            + DATE.format(payment.dueAt(order)) + "</b>. Nicht rechtzeitig bezahlte Reservierungen werden "
            + "automatisch storniert.";
    }

    private String layout(String title, String preheader, List<String> cards) {
        String spacer = "<div style=\"height:16px;line-height:16px;font-size:0\">&nbsp;</div>";
        return "<!doctype html><html lang=\"de\"><head><meta charset=\"utf-8\">"
            + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            + "<meta name=\"x-apple-disable-message-reformatting\">"
            + "<meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\">"
            + "<title>" + esc(title) + "</title>"
            + "<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}"
            + "img{border:0;outline:none;text-decoration:none;"
            + "-ms-interpolation-mode:bicubic}"
            + "@media only screen and (max-width:600px){.wrap{padding:12px 8px!important}"
            + ".card{padding:22px 16px!important}.mast{padding:20px 16px!important}.wordmark{font-size:42px!important}.tpx{padding-left:14px!important;padding-right:14px!important}"
            + ".hero{font-size:26px!important}.btn{width:100%!important}.btn a{display:block!important}"
            + ".col{display:block!important;width:100%!important;padding:0!important}"
            + ".qr{padding:20px 0 0!important}}</style></head>"
            + "<body style=\"margin:0;padding:0;background:" + CANVAS + "\">"
            // Preview text in the inbox list, hidden in the mail itself.
            + "<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all\">" + esc(preheader)
            + "</div>"
            + TABLE + " bgcolor=\"" + CANVAS + "\" style=\"background:" + CANVAS + "\"><tr>"
            + "<td align=\"center\" class=\"wrap\" style=\"padding:40px 16px\">"
            + "<!--[if mso]><table role=\"presentation\" width=\"560\" align=\"center\" cellpadding=\"0\" "
            + "cellspacing=\"0\"><tr><td><![endif]-->"
            + "<div style=\"max-width:560px;margin:0 auto;text-align:left\">"
            + masthead() + String.join(spacer, cards)
            + "<div style=\"padding:24px 8px 0;font:400 12px/1.6 " + FONT + ";color:" + MUTED + ";text-align:center\">"
            + "Maturaball der HTL Leonding · CARS – 5 Jahre auf der Überholspur<br>"
            + "Fragen? Schreib uns an <a href=\"mailto:" + esc(config.supportEmail()) + "\" style=\"color:" + MUTED
            + "\">" + esc(config.supportEmail()) + "</a><br>"
            + "Diese E-Mail wurde automatisch versendet.</div>"
            + "</div>"
            + "<!--[if mso]></td></tr></table><![endif]-->"
            + "</td></tr></table></body></html>";
    }

    private static String card(String html) {
        return TABLE + " bgcolor=\"#FFFFFF\" style=\"background:#FFFFFF;border:1px solid " + LINE + ";"
            + "border-radius:0 0 16px 16px;border-collapse:separate\"><tr><td class=\"card\" style=\"padding:30px 32px;overflow-wrap:anywhere\">" + html
            + "</td></tr></table>";
    }

    /** Live text and table cells keep the branding visible even when remote images are blocked. */
    private static String masthead() {
        String square = "<td width=\"10\" height=\"10\" bgcolor=\"" + GOLD
            + "\" style=\"font-size:0;line-height:0\">&nbsp;</td>";
        String gap = "<td width=\"10\" height=\"10\"></td>";
        String flag = AUTO_TABLE + " aria-hidden=\"true\"><tr>" + (square + gap).repeat(3)
            + "</tr><tr>" + (gap + square).repeat(3) + "</tr><tr>" + (square + gap).repeat(3)
            + "</tr></table>";
        return TABLE + " bgcolor=\"" + RED + "\" style=\"background:" + RED
            + ";border-radius:16px 16px 0 0;border-collapse:separate\"><tr>"
            + "<td class=\"mast\" style=\"padding:24px 32px;border-bottom:4px solid " + GOLD + "\">"
            + TABLE + "><tr><td style=\"font:700 11px/1.5 " + FONT + ";letter-spacing:.12em;color:#FFFFFF\">"
            + "HTL LEONDING &nbsp; / &nbsp; MATURABALL 2027</td></tr></table>"
            + TABLE + " style=\"margin:8px 0 4px\"><tr><td class=\"wordmark\" style=\"color:" + GOLD
            + ";font:italic 700 54px/1.05 Georgia,serif;letter-spacing:-.05em\">CARS</td>"
            + "<td align=\"right\" valign=\"middle\">" + flag + "</td></tr></table>"
            + "<div style=\"font:700 16px/1.4 " + FONT + ";color:#FFFFFF\">5 Jahre auf der Überholspur</div>"
            + "</td></tr></table>";
    }

    private static String pill(String text, String bg, String fg, String border) {
        return "<span style=\"display:inline-block;background:" + bg + ";border:1px solid " + border + ";"
            + "border-radius:999px;padding:4px 10px;font:600 12px/1.2 " + FONT + ";color:" + fg
            + ";white-space:nowrap\">" + esc(text) + "</span>";
    }

    private static String chip(String html) {
        return "<span style=\"display:inline-block;margin:6px 6px 0 0;background:" + CHIP + ";border-radius:6px;"
            + "padding:3px 8px;font:500 12px/1.5 " + FONT + ";color:#751016;" + NUM + "\">" + html + "</span>";
    }

    private static String h1(String html) {
        return "<h1 style=\"margin:0 0 12px;font:700 26px/1.25 " + FONT + ";letter-spacing:-0.025em;color:" + INK
            + "\">" + html + "</h1>";
    }

    private static String p(String html) {
        return "<p style=\"margin:0 0 16px;font:400 15px/1.6 " + FONT + ";color:" + BODY + "\">" + html + "</p>";
    }

    private static String muted(String html, String margin) {
        return "<p style=\"margin:" + margin + ";font:400 13px/1.55 " + FONT + ";color:" + MUTED + "\">" + html
            + "</p>";
    }

    /** Small uppercase section label. */
    private static String label(String html) {
        return "<div style=\"margin:32px 0 12px;font:700 12px/1.4 " + FONT + ";letter-spacing:.09em;"
            + "text-transform:uppercase;color:" + RED + "\">" + html + "</div>";
    }

    /** Stacked label/value pair. */
    private static String field(String label, String valueHtml) {
        return "<div style=\"font:500 12px/1.4 " + FONT + ";color:" + MUTED + "\">" + esc(label) + "</div>"
            + "<div style=\"margin:2px 0 12px;font:600 15px/1.45 " + FONT + ";color:" + INK + ";" + NUM + "\">"
            + valueHtml + "</div>";
    }

    private static String surface(String html, String margin) {
        return TABLE + " bgcolor=\"" + SURFACE + "\" style=\"margin:" + margin + ";background:" + SURFACE + ";"
            + "border-radius:12px;border-collapse:separate\"><tr><td style=\"border-left:4px solid " + GOLD + ";padding:16px 18px;font:400 14px/1.55 "
            + FONT + ";color:" + BODY + "\">" + html + "</td></tr></table>";
    }

    /** Gold action button; full width on phones. */
    private static String button(String href, String label) {
        return AUTO_TABLE + " class=\"btn\" style=\"margin:22px 0 14px\"><tr><td align=\"center\" bgcolor=\"" + GOLD
            + "\" style=\"background:" + GOLD + ";border-radius:8px\"><a href=\"" + esc(href) + "\" target=\"_blank\" "
            + "style=\"display:inline-block;padding:14px 24px;font:700 15px/1.3 " + FONT + ";color:" + INK + ";"
            + "text-decoration:none;border-radius:8px\">" + esc(label) + "</a></td></tr></table>";
    }

    /** Line item: title, muted detail and optional chips on the left; amount right-aligned. */
    private static String item(String title, String detail, String chips, String amount) {
        return "<tr><td valign=\"top\" style=\"padding:0 16px 14px 0\">"
            + "<div style=\"font:600 15px/1.4 " + FONT + ";color:" + INK + "\">" + title + "</div>"
            + "<div style=\"font:400 13px/1.5 " + FONT + ";color:" + MUTED + ";" + NUM + "\">" + esc(detail) + "</div>"
            + chips + "</td><td align=\"right\" valign=\"top\" style=\"padding:0 0 14px;font:500 15px/1.4 " + FONT
            + ";color:" + INK + ";" + NUM + "white-space:nowrap\">" + amount + "</td></tr>";
    }

    // ---- plain-text building blocks ---------------------------------------------------------------

    private static String section(String title) {
        String upper = title.toUpperCase(Locale.GERMAN);
        return upper + "\n" + "=".repeat(Math.min(TEXT_WIDTH, upper.length())) + "\n";
    }

    private static String kvText(String label, String value) {
        return String.format("%-20s %s\n", label + ":", value);
    }

    /** Left text and a right-aligned amount on one line (amount on its own line if it doesn't fit). */
    private static String line(String left, String right) {
        int gap = TEXT_WIDTH - left.length() - right.length();
        return gap >= 2
            ? left + " ".repeat(gap) + right + "\n"
            : left + "\n" + " ".repeat(Math.max(0, TEXT_WIDTH - right.length())) + right + "\n";
    }

    private String textFooter() {
        return "\n--\nMaturaball der HTL Leonding · CARS – 5 Jahre auf der Überholspur\n"
            + "Fragen? Schreib uns an " + config.supportEmail() + "\n"
            + "Diese E-Mail wurde automatisch versendet.\n";
    }

    // ---- formatting -------------------------------------------------------------------------------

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