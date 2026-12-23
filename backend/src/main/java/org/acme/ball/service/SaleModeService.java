package org.acme.ball.service;

import io.quarkus.logging.Log;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.util.Optional;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.PresaleValidationDto;
import org.acme.ball.entity.PresaleToken;
import org.acme.ball.entity.SaleMode;
import org.acme.ball.entity.SaleSetting;
import org.acme.ball.repository.PresaleTokenRepository;

/**
 * The sale mode ({@link SaleMode}) and the gate it puts in front of seat holds and orders. The mode
 * chosen in the admin panel is stored in {@link SaleSetting}; until then (and after a test reset)
 * {@code ball.sale.mode} applies. In {@code PRESALE} mode a hold needs a valid, unused presale
 * token and an order uses it up ({@link #lockForOrder}); in {@code COMING_SOON} nobody can buy.
 * This is an extra gate on top of the presale date window and the logins, which stay unchanged.
 */
@ApplicationScoped
public class SaleModeService {

    private final SaleMode defaultMode;
    private final PresaleTokenRepository tokens;

    public SaleModeService(BallConfig config, PresaleTokenRepository tokens) {
        this.tokens = tokens;
        this.defaultMode = SaleMode.parse(config.sale().mode());
        if (defaultMode == null) {
            throw new IllegalStateException("SALE_MODE ist ungültig: '" + config.sale().mode()
                + "'. Erlaubt sind COMING_SOON, PRESALE oder PUBLIC.");
        }
    }

    void logMode(@Observes StartupEvent event) {
        Log.infof("Verkaufsmodus beim Start: %s", current());
    }

    @Transactional
    public SaleMode current() {
        SaleSetting setting = SaleSetting.findById(SaleSetting.ID);
        return setting == null ? defaultMode : setting.mode;
    }

    @Transactional
    public SaleMode set(SaleMode mode, Instant now) {
        if (mode == null) {
            throw ApiException.badRequest("INVALID_MODE", "Erlaubt sind COMING_SOON, PRESALE oder PUBLIC.");
        }
        SaleSetting setting = SaleSetting.findById(SaleSetting.ID);
        if (setting == null) {
            setting = new SaleSetting();
            setting.id = SaleSetting.ID;
            setting.mode = mode;
            setting.updatedAt = now;
            setting.persist();
        } else {
            setting.mode = mode;
            setting.updatedAt = now;
        }
        Log.infof("Verkaufsmodus geändert: %s", mode);
        return mode;
    }

    /** Public check of a link; does not use it up. */
    @Transactional
    public PresaleValidationDto validate(String token) {
        Optional<PresaleToken> found = find(token);
        boolean used = found.map(t -> t.used).orElse(false);
        boolean valid = found.isPresent() && !used;
        return new PresaleValidationDto(valid, found.map(t -> t.email).orElse(null), used);
    }

    /** Seat holds (and the early check of an order): may this caller buy right now? Nothing is locked. */
    @Transactional
    public void requireCanBuy(String token) {
        switch (current()) {
            case PUBLIC -> { }
            case COMING_SOON -> throw comingSoon();
            case PRESALE -> usable(find(token), token);
        }
    }

    /**
     * Inside the order transaction, after the category locks (lock order: categories → presale token;
     * {@code OrderService.discardUndelivered} also takes the token last). Returns the row-locked token
     * the new order uses up, or {@code null} outside the presale.
     */
    public PresaleToken lockForOrder(String token) {
        return switch (current()) {
            case PUBLIC -> null;
            case COMING_SOON -> throw comingSoon();
            case PRESALE -> usable(blank(token) ? Optional.empty() : tokens.findByTokenForUpdate(token.strip()), token);
        };
    }

    /** Marks the locked token as used by the order. */
    public void use(PresaleToken token, String orderCode, Instant now) {
        token.used = true;
        token.usedAt = now;
        token.orderCode = orderCode;
    }

    /** The order was discarded because its confirmation mail failed: the link works again. */
    public void free(String orderCode) {
        tokens.findByOrderCode(orderCode).ifPresent(t -> {
            t.used = false;
            t.usedAt = null;
            t.orderCode = null;
        });
    }

    private Optional<PresaleToken> find(String token) {
        return blank(token) ? Optional.empty() : tokens.findByToken(token.strip());
    }

    private static boolean blank(String token) {
        return token == null || token.isBlank() || token.length() > 100;
    }

    private static PresaleToken usable(Optional<PresaleToken> found, String raw) {
        if (blank(raw)) {
            throw new ApiException(403, "PRESALE_TOKEN_REQUIRED", "Aktuell läuft der exklusive Presale für "
                + "Maturantinnen und Maturanten. Tickets gibt es nur über deinen persönlichen Presale-Link.");
        }
        PresaleToken t = found.orElseThrow(() -> new ApiException(403, "PRESALE_TOKEN_INVALID",
            "Dieser Presale-Link ist ungültig. Bitte verwende den Link aus deiner Einladungs-E-Mail."));
        if (t.used) {
            throw new ApiException(403, "PRESALE_TOKEN_USED",
                "Dieser Presale-Link wurde bereits für eine Bestellung verwendet und gilt nur einmal.");
        }
        return t;
    }

    private static ApiException comingSoon() {
        return new ApiException(403, "SALE_NOT_OPEN", "Der Ticketverkauf ist bald verfügbar.");
    }
}
