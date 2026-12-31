package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.text.Normalizer;
import java.util.List;
import org.acme.ball.entity.Ticket;
import org.acme.ball.entity.TicketType;
import org.acme.ball.repository.TicketRepository;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;

/**
 * One PDF with every printed ball card ({@link Ticket#printedTicket}) of all non-cancelled orders:
 * exactly one ticket per page, A6 landscape (148 × 105 mm) with a thin cut frame, so the file can be
 * printed on card stock or several pages per sheet. The QR code is the same PNG as
 * {@code GET /api/orders/<id>/tickets/<ticketNumber>/qr} (only the random token, never the number).
 * Text uses the standard Helvetica/Courier fonts in WinAnsi encoding, which covers ä, ö, ü, ß, €, „“ –
 * and ·; anything else is transliterated or replaced, so an unusual name never breaks the export.
 */
@ApplicationScoped
public class PrintedTicketPdfService {

    /** A6 landscape in points. */
    static final PDRectangle PAGE = new PDRectangle(PDRectangle.A6.getHeight(), PDRectangle.A6.getWidth());
    private static final float MARGIN = 17; // 6 mm cut frame
    private static final float QR_SIZE = 140;
    private static final Color INK = new Color(0x11, 0x11, 0x11);
    private static final Color MUTED = new Color(0x6E, 0x6E, 0x73);
    private static final Color RED = new Color(0x6B, 0x14, 0x20);
    private static final Color LINE = new Color(0xD9, 0xC9, 0xCD);

    public static final String TITLE = "HTL Leonding Maturaball";

    private final TicketRepository tickets;
    private final QrCodeService qr;

    public PrintedTicketPdfService(TicketRepository tickets, QrCodeService qr) {
        this.tickets = tickets;
        this.qr = qr;
    }

    /** The PDF and how many tickets (= pages) it holds. */
    public record Pdf(byte[] bytes, int pages) {
    }

    /** 404 {@code NO_PRINTED_TICKETS} while no paid order has printed cards. */
    @Transactional
    public Pdf printedTickets() {
        List<Ticket> printed = tickets.findPrinted();
        if (printed.isEmpty()) {
            throw new ApiException(404, "NO_PRINTED_TICKETS",
                "Es gibt noch keine gedruckten Tickets. Sie entstehen, sobald eine Bestellung mit gedruckten "
                    + "Ballkarten als bezahlt markiert ist.");
        }
        PDType1Font regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        PDType1Font bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
        PDType1Font mono = new PDType1Font(Standard14Fonts.FontName.COURIER_BOLD);
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDDocumentInformation info = doc.getDocumentInformation();
            info.setTitle("Gedruckte Tickets – " + TITLE);
            info.setCreator(TITLE);
            for (Ticket t : printed) {
                page(doc, t, regular, bold, mono);
            }
            doc.save(out);
            return new Pdf(out.toByteArray(), printed.size());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private void page(PDDocument doc, Ticket t, PDFont regular, PDFont bold, PDFont mono) throws IOException {
        PDPage page = new PDPage(PAGE);
        doc.addPage(page);
        float w = PAGE.getWidth();
        float h = PAGE.getHeight();
        PDImageXObject code = PDImageXObject.createFromByteArray(doc, qr.png(TicketService.qrPayload(t)),
            t.ticketNumber + ".png");
        try (PDPageContentStream c = new PDPageContentStream(doc, page)) {
            // Cut frame and an accent bar on the left
            c.setStrokingColor(LINE);
            c.setLineWidth(0.6f);
            c.addRect(MARGIN, MARGIN, w - 2 * MARGIN, h - 2 * MARGIN);
            c.stroke();
            c.setNonStrokingColor(RED);
            c.addRect(MARGIN, MARGIN, 6, h - 2 * MARGIN);
            c.fill();

            float x = MARGIN + 20;
            float right = w - MARGIN - 12;
            // Header across the full width: what this is, where and when
            text(c, bold, 7.5f, RED, x, h - MARGIN - 22, "MATURABALL 2027 · CARS – 5 JAHRE AUF DER ÜBERHOLSPUR",
                right - x);
            text(c, bold, 17, INK, x, h - MARGIN - 42, TITLE, right - x);
            text(c, regular, 8.5f, MUTED, x, h - MARGIN - 56,
                MailTemplates.EVENT_LOCATION + " · " + MailTemplates.EVENT_DATE, right - x);
            c.setStrokingColor(LINE);
            c.setLineWidth(0.6f);
            c.moveTo(x, h - MARGIN - 64);
            c.lineTo(right, h - MARGIN - 64);
            c.stroke();

            // QR code on the right below the header
            float qrX = right - QR_SIZE;
            float qrY = h - MARGIN - 72 - QR_SIZE;
            c.drawImage(code, qrX, qrY, QR_SIZE, QR_SIZE);
            centered(c, regular, 7.5f, MUTED, qrX + QR_SIZE / 2, qrY - 9,
                "Ticket " + t.position + " von " + t.order.cards() + " · Einlass mit QR-Code");

            // Ticket data on the left
            float textWidth = qrX - x - 10;
            float y = h - MARGIN - 86;
            boolean seatCard = t.category == TicketType.SEATED;
            text(c, bold, 12.5f, INK, x, y, seatCard ? "Sitzplatzkarte (ohne Eintritt)" : "Standard-Ticket",
                textWidth);
            y -= 15;
            if (t.seat != null) {
                text(c, regular, 10, INK, x, y, "Sitzplatz: " + t.seat.table.hallName + " · Tisch "
                    + t.seat.table.tableNumber + " · Platz " + t.seat.seatNumber, textWidth);
            } else {
                text(c, regular, 10, MUTED, x, y, "Ohne reservierten Sitzplatz", textWidth);
            }
            y -= 13;
            if (seatCard) {
                text(c, regular, 8.5f, MUTED, x, y, "Gilt nur zusammen mit einem Eintrittsticket.", textWidth);
                y -= 12;
            }
            y -= 12;
            label(c, regular, x, y, "NAME");
            text(c, bold, 11, INK, x, y - 13, t.order.name, textWidth);
            y -= 32;
            label(c, regular, x, y, "BESTELLUNG");
            text(c, regular, 10, INK, x, y - 13, t.order.code, textWidth);

            // Ticket number large at the bottom left
            label(c, regular, x, MARGIN + 34, "TICKET-NR.");
            text(c, mono, 16, INK, x, MARGIN + 16, t.ticketNumber, textWidth);
        }
    }

    private static void label(PDPageContentStream c, PDFont font, float x, float y, String s) throws IOException {
        text(c, font, 7, MUTED, x, y, s, Float.MAX_VALUE);
    }

    /** One line, shortened with "…" if it is wider than {@code maxWidth}. */
    private static void text(PDPageContentStream c, PDFont font, float size, Color color, float x, float y, String s,
                             float maxWidth) throws IOException {
        String line = fit(font, size, safe(font, s), maxWidth);
        c.beginText();
        c.setFont(font, size);
        c.setNonStrokingColor(color);
        c.newLineAtOffset(x, y);
        c.showText(line);
        c.endText();
    }

    private static void centered(PDPageContentStream c, PDFont font, float size, Color color, float cx, float y,
                                 String s) throws IOException {
        String line = safe(font, s);
        float width = width(font, size, line);
        text(c, font, size, color, cx - width / 2, y, line, Float.MAX_VALUE);
    }

    static String fit(PDFont font, float size, String s, float maxWidth) throws IOException {
        if (width(font, size, s) <= maxWidth) {
            return s;
        }
        String t = s;
        while (!t.isEmpty() && width(font, size, t + "…") > maxWidth) {
            t = t.substring(0, t.length() - 1);
        }
        return t.stripTrailing() + "…";
    }

    private static float width(PDFont font, float size, String s) throws IOException {
        return font.getStringWidth(s) / 1000 * size;
    }

    /**
     * Keeps every character the font can encode (WinAnsi: German umlauts, ß, €, quotes, dashes);
     * others lose their accent (ł → ?, é stays é, ő → o) or become "?".
     */
    static String safe(PDFont font, String s) {
        if (s == null) {
            return "";
        }
        StringBuilder out = new StringBuilder();
        s.codePoints().forEach(cp -> {
            String ch = new String(Character.toChars(cp));
            if (Character.isWhitespace(cp)) {
                out.append(' ');
            } else if (encodable(font, ch)) {
                out.append(ch);
            } else {
                String base = Normalizer.normalize(ch, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
                out.append(!base.isEmpty() && encodable(font, base) ? base : "?");
            }
        });
        return out.toString();
    }

    private static boolean encodable(PDFont font, String ch) {
        try {
            font.encode(ch);
            return true;
        } catch (IOException | IllegalArgumentException e) {
            return false;
        }
    }
}
