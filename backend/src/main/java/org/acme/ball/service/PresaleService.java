package org.acme.ball.service;

import io.quarkus.logging.Log;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Optional;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.ConfigDto;
import org.acme.ball.entity.SaleMode;

/**
 * The online presale window from {@code PRESALE_START} / {@code PRESALE_END}. Accepted formats:
 * {@code 2027-01-10T18:00:00+01:00}, {@code 2027-01-10T18:00} (Vienna time) or {@code 2027-01-10}
 * (start of that day in Vienna). Empty start = open now, empty end = no end. New seat holds and
 * orders are only accepted inside the window; existing orders can still be confirmed and paid.
 */
@ApplicationScoped
public class PresaleService {

    public enum Status { NOT_STARTED, ACTIVE, ENDED }

    static final ZoneId VIENNA = ZoneId.of("Europe/Vienna");
    private static final DateTimeFormatter HUMAN = DateTimeFormatter.ofPattern("dd.MM.yyyy 'um' HH:mm 'Uhr'")
        .withZone(VIENNA);

    private final BallConfig config;
    private final Instant start;
    private final Instant end;

    public PresaleService(BallConfig config) {
        this.config = config;
        this.start = parse("PRESALE_START", config.presale().start());
        this.end = parse("PRESALE_END", config.presale().end());
        if (start != null && end != null && !end.isAfter(start)) {
            throw new IllegalStateException("PRESALE_END muss nach PRESALE_START liegen.");
        }
    }

    void logStatus(@Observes StartupEvent event) {
        Log.infof("Online-Vorverkauf: %s (Start %s, Ende %s)", status(Instant.now()),
            start == null ? "sofort" : HUMAN.format(start), end == null ? "offen" : HUMAN.format(end));
    }

    public Status status(Instant now) {
        if (start != null && now.isBefore(start)) {
            return Status.NOT_STARTED;
        }
        if (end != null && !now.isBefore(end)) {
            return Status.ENDED;
        }
        return Status.ACTIVE;
    }

    /** Guards new seat holds and orders. */
    public void requireOpen(Instant now) {
        switch (status(now)) {
            case NOT_STARTED -> throw new ApiException(403, "PRESALE_NOT_STARTED",
                "Der Vorverkauf hat noch nicht begonnen. Er startet am " + HUMAN.format(start) + ".");
            case ENDED -> throw new ApiException(403, "PRESALE_ENDED",
                "Der Online-Vorverkauf ist bereits geschlossen.");
            case ACTIVE -> { }
        }
    }

    public ConfigDto config(Instant now, SaleMode saleMode) {
        return new ConfigDto(start == null ? null : Timestamps.format(start), end == null ? null : Timestamps.format(end),
            status(now).name(), config.supportEmail(), config.payment().deadlineDays(),
            config.keycloak().issuer(), config.keycloak().frontendClientId(), saleMode.name());
    }

    /** Parses one of the accepted formats; an invalid value stops the start with a clear message. */
    public static Instant parse(String name, Optional<String> raw) {
        String value = raw.map(String::strip).orElse("");
        if (value.isEmpty()) {
            return null;
        }
        try {
            return OffsetDateTime.parse(value).toInstant();
        } catch (DateTimeParseException ignored) {
            // try the other formats
        }
        try {
            return LocalDateTime.parse(value).atZone(VIENNA).toInstant();
        } catch (DateTimeParseException ignored) {
            // try a plain date
        }
        try {
            return LocalDate.parse(value).atStartOfDay(VIENNA).toInstant();
        } catch (DateTimeParseException e) {
            throw new IllegalStateException(name + " ist kein gültiges Datum: '" + value
                + "'. Erwartet z. B. 2027-01-10T18:00:00+01:00 oder 2027-01-10T18:00.", e);
        }
    }
}
