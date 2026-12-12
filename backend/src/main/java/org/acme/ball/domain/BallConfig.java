package org.acme.ball.domain;

import java.math.BigDecimal;
import java.util.List;

/** Event configuration. Values mirror the Maturaball prototype's sample data. */
public final class BallConfig {

    public static final List<String> HALLS = List.of("Festsaal", "Spiegelsaal", "Gartensaal");
    public static final BigDecimal PRICE_STANDING = BigDecimal.valueOf(35);
    public static final BigDecimal PRICE_SEATED = BigDecimal.valueOf(45);
    public static final int STANDING_CAPACITY = 600;
    public static final int TABLES_PER_HALL = 4;
    public static final int SEATS_PER_TABLE = 8;
    public static final int MAX_PER_ORDER = 6;

    private BallConfig() {
    }

    public static BigDecimal price(TicketType type) {
        return type == TicketType.SEATED ? PRICE_SEATED : PRICE_STANDING;
    }

    public static boolean isValid(Seat seat) {
        return seat.hall() >= 0 && seat.hall() < HALLS.size()
            && seat.table() >= 1 && seat.table() <= TABLES_PER_HALL
            && seat.seat() >= 1 && seat.seat() <= SEATS_PER_TABLE;
    }
}
