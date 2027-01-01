package org.acme.ball.config;

import io.smallrye.config.ConfigMapping;
import io.smallrye.config.WithDefault;
import java.math.BigDecimal;
import java.util.Map;
import java.util.Optional;

/** Static event settings from the {@code ball.*} keys in {@code application.properties}. */
@ConfigMapping(prefix = "ball")
public interface BallConfig {

    Payment payment();

    Reservation reservation();

    Mail mail();

    /** Ticket prices in euros. */
    Prices prices();

    interface Prices {
        /** Regular standard ticket = admission (guests, additional tickets). */
        @WithDefault("28.00")
        BigDecimal standard();

        /** Discounted standard ticket for a signed-in HTL account, at most one per account. */
        @WithDefault("26.00")
        BigDecimal student();

        /** Admission at the evening box office (only shown, not sold online). */
        @WithDefault("32.00")
        BigDecimal evening();

        /**
         * Seat surcharge per seat and hall, on top of an admission ticket. Key: the hall name in lower
         * case with spaces as dashes ({@code bildersaal}, {@code roter-saal}, …); every hall with sellable
         * tables needs one (checked at startup).
         */
        Map<String, BigDecimal> hall();
    }

    /** HTL Leonding Keycloak (OIDC); token checks themselves are configured under {@code quarkus.oidc}. */
    Keycloak keycloak();

    interface Keycloak {
        /** Realm URL, e.g. {@code https://auth-dev.htl-leonding.ac.at/realms/htl-leonding}. */
        String issuer();

        /** Public client used by the Angular app (also the expected {@code azp}). */
        String frontendClientId();

        /** Expected {@code aud} of access tokens (the backend client). */
        String audience();

        /** The admins: e-mail addresses from {@code ADMIN_USERS}, matched case-insensitively. */
        Optional<java.util.List<String>> adminUsers();

        /** Door staff: e-mail addresses from {@code SCANNER_USERS}, matched like {@link #adminUsers()}. */
        Optional<java.util.List<String>> scannerUsers();
    }

    /**
     * Ticket number ranges ({@code 000001}…). Orders with printed ball cards get numbers from the
     * printed range (the print shop numbers its cards the same way), digital-only orders from the
     * digital range above it, so no number is ever given out twice. Checked at startup.
     */
    Tickets tickets();

    interface Tickets {
        /** First number for printed cards ({@code TICKET_PRINTED_START}). */
        @WithDefault("1")
        int printedStart();

        /** Last number for printed cards ({@code TICKET_PRINTED_END}); no more printed cards after it. */
        @WithDefault("1000")
        int printedEnd();

        /** First number for digital-only tickets ({@code TICKET_DIGITAL_START}), above the printed range. */
        @WithDefault("1001")
        int digitalStart();

        /**
         * Planned number of admission tickets ({@code TICKET_PLANNED_MAX}). Only a warning in the admin
         * overview once more are sold; the hard limit is the Standard-Ticket quota in import.sql (2000).
         */
        @WithDefault("1800")
        int plannedMax();
    }

    /** Surcharge per ticket for printed tickets to pick up, in euros. */
    @WithDefault("3.00")
    BigDecimal printedTicketFee();

    /** Support contact shown on the website and in the e-mails ({@code SUPPORT_EMAIL}). */
    String supportEmail();

    /** Online presale window ({@code PRESALE_START}/{@code PRESALE_END}); see {@code PresaleService}. */
    Presale presale();

    interface Presale {
        /** ISO timestamp; empty = already open. */
        Optional<String> start();

        /** ISO timestamp; empty = no end. */
        Optional<String> end();
    }


    /** Vorball (pre-ball) at the Empire: a separate shop with physical cards only. */
    Vorball vorball();

    interface Vorball {
        /** Date of the Vorball (Vienna). */
        @WithDefault("2027-02-27")
        java.time.LocalDate date();

        @WithDefault("Empire")
        String venue();

        /** Vorball-Ticket (entry on the Vorball evening), in euros. */
        @WithDefault("8.00")
        BigDecimal priceEvent();

        /** Empire-Saison-Ticket (one entry during the Empire season), in euros. */
        @WithDefault("10.00")
        BigDecimal priceSeason();

        @WithDefault("1000")
        int capacityEvent();

        @WithDefault("500")
        int capacitySeason();

        /** Cards per order, both kinds together. */
        @WithDefault("10")
        int maxPerOrder();

        /**
         * Minutes to confirm the e-mail address; unconfirmed orders are cancelled after it and their cards
         * are free again.
         */
        @WithDefault("60")
        int confirmMinutes();

        /** Prefix of the reference code, e.g. {@code VORBALL-2026} → {@code VORBALL-2026-7K3QX9}. */
        @WithDefault("VORBALL-2026")
        String referencePrefix();
    }

    /** Sale mode at start ({@code SALE_MODE}); the admin panel can switch it at runtime. */
    Sale sale();

    interface Sale {
        /** {@code COMING_SOON}, {@code PRESALE} (only with a presale invite link) or {@code PUBLIC}. */
        @WithDefault("PRESALE")
        String mode();
    }

    /** Maximum number of admission tickets (standard / student) in one order. */
    @WithDefault("10")
    int maxPerOrder();

    /** Maximum number of seats in one order (in addition to the tickets). */
    @WithDefault("10")
    int maxSeatsPerOrder();

    interface Payment {
        String iban();

        String bic();

        String recipient();

        /** Prefix of the bank-transfer reference, e.g. {@code BALL-2026} → {@code BALL-2026-00042}. */
        String referencePrefix();

        /**
         * Days to pay after the reservation; due at the end of that day (Vienna). Unpaid orders are
         * cancelled automatically afterwards.
         */
        @WithDefault("7")
        int deadlineDays();
    }

    interface Reservation {
        /** How long an unconfirmed seat reservation holds its seats before they are released. */
        int timeoutMinutes();

        /** Pre-order seat hold ("Weiter" in the seat plan), in minutes. */
        @WithDefault("10")
        int holdMinutes();

        /** How often {@code SeatCleanupScheduler} looks for expired reservations, e.g. {@code 30s}. */
        @WithDefault("30s")
        String cleanupInterval();
    }

    interface Mail {
        /** Address of the frontend, used for links in e-mails, e.g. {@code http://localhost:4200}. */
        @WithDefault("http://localhost:4200")
        String publicUrl();

        /** Display name of the sender, e.g. {@code Maturaball HTL Leonding <absender@gmail.com>}. */
        @WithDefault("Maturaball HTL Leonding")
        String senderName();
    }
}
