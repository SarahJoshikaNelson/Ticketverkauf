package org.acme.ball.entity;

import java.util.Locale;

/**
 * Who may buy right now. {@code COMING_SOON}: nobody; {@code PRESALE}: only with a valid, unused
 * presale invite link (Maturantinnen und Maturanten); {@code PUBLIC}: everyone. The presale date
 * window ({@code PRESALE_START}/{@code PRESALE_END}) applies in addition.
 */
public enum SaleMode {
    COMING_SOON, PRESALE, PUBLIC;

    /** {@code coming_soon}, {@code COMING-SOON}, … → the enum; {@code null} when unknown. */
    public static SaleMode parse(String value) {
        if (value == null) {
            return null;
        }
        String v = value.strip().toUpperCase(Locale.ROOT).replace('-', '_');
        for (SaleMode m : values()) {
            if (m.name().equals(v)) {
                return m;
            }
        }
        return null;
    }
}
