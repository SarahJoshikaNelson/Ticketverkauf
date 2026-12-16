package org.acme.ball.config;

import io.smallrye.config.ConfigMapping;
import io.smallrye.config.WithDefault;
import java.math.BigDecimal;
import java.util.Optional;

/** Static event settings from the {@code ball.*} keys in {@code application.properties}. */
@ConfigMapping(prefix = "ball")
public interface BallConfig {

    Payment payment();

    Reservation reservation();

    Mail mail();

    /** Two-digit enrollment year of the graduating class, e.g. {@code 22} for {@code if220123@…}. */
    int graduatingEnrollmentYear();

    /** Surcharge per ticket for printed tickets to pick up, in euros. */
    @WithDefault("1.50")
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

    /** Password of the admin area ({@code ADMIN_PASSWORD}). Without it the admin area stays locked. */
    Optional<String> adminPassword();

    /** Maximum number of tickets (or seats) in one order. */
    @WithDefault("6")
    int maxPerOrder();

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
