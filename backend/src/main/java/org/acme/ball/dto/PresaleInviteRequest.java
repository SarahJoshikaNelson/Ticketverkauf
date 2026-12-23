package org.acme.ball.dto;

import java.util.List;

/** {@code emails} as a list and/or {@code text} pasted from a list or CSV (one address per line). */
public record PresaleInviteRequest(List<String> emails, String text) {
}
