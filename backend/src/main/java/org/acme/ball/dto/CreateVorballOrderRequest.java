package org.acme.ball.dto;

/**
 * A Vorball order: {@code quantityEvent} Vorball-Tickets plus {@code quantitySeason} Empire-Saison-Tickets
 * (together 1 … {@code ball.vorball.max-per-order}). Prices are never taken from the client.
 * {@code gratisToken}: a Maturanten gratis link; then exactly 1 Vorball-Ticket, free, for the link's address.
 */
public record CreateVorballOrderRequest(String firstName, String lastName, String email, int quantityEvent,
                                        int quantitySeason, boolean consent, String gratisToken) {
}
