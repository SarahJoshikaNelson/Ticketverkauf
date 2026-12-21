package org.acme.ball.service;

import java.util.Optional;

/**
 * Who asks for an order: its access token (in the e-mail link and the buyer's browser), the
 * signed-in HTL account or confirmed guest address, and whether the HTL account is an admin.
 */
public record OrderViewer(String token, Optional<HtlAccount> account, Optional<GuestRef> guest, boolean admin) {

    public static OrderViewer withToken(String token) {
        return new OrderViewer(token, Optional.empty(), Optional.empty(), false);
    }
}
