package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * The caller's login state; never a 401: without login {@code authenticated: false}.
 * {@code accountType}: {@code htl} (Keycloak) or {@code guest} (guest account).
 * {@code canBuyStudentTicket}: HTL login and no active order with the 23 € student ticket yet.
 * {@code isAdmin}: HTL login whose e-mail is listed in {@code ADMIN_USERS}.
 * {@code isScanner}: HTL login listed in {@code SCANNER_USERS} or {@code ADMIN_USERS}.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record MeDto(boolean authenticated, String accountType, String username, String name, String email,
                    @JsonProperty("isAdmin") boolean admin, @JsonProperty("isScanner") boolean scanner,
                    boolean canBuyStudentTicket) {
}
