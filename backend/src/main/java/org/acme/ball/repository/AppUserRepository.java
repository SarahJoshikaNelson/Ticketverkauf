package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.Optional;
import org.acme.ball.entity.AppUser;

@ApplicationScoped
public class AppUserRepository implements PanacheRepository<AppUser> {

    public Optional<AppUser> findByEmail(String email) {
        return find("email", email).firstResultOptional();
    }

    /** A user who has confirmed at least one login link. */
    public Optional<AppUser> findLoggedIn(String email) {
        return find("email = ?1 and lastLoginAt is not null", email).firstResultOptional();
    }
}
