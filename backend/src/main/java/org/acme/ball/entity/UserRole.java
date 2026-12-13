package org.acme.ball.entity;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Role derived from the school e-mail address. ADMIN is only assigned through seed data. */
public enum UserRole {
    @JsonProperty("student") STUDENT,
    @JsonProperty("teacher") TEACHER,
    @JsonProperty("guest") GUEST,
    @JsonProperty("admin") ADMIN
}
