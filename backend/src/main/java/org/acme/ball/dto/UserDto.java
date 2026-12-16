package org.acme.ball.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.acme.ball.entity.UserRole;

public record UserDto(String name, String email, UserRole role,
                      @JsonProperty("isGraduatingClass") boolean isGraduatingClass) {
}
