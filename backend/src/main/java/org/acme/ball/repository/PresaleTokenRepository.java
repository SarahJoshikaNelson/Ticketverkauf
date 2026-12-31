package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.acme.ball.entity.PresaleToken;

@ApplicationScoped
public class PresaleTokenRepository implements PanacheRepository<PresaleToken> {

    public Optional<PresaleToken> findByToken(String token) {
        return find("token", token).firstResultOptional();
    }

    /**
     * With a row lock, so two parallel orders cannot both use the same link. Re-reads the row even if
     * the token is already loaded in this transaction (an earlier unlocked check), so {@code used} is
     * never a stale value from before the lock.
     */
    public Optional<PresaleToken> findByTokenForUpdate(String token) {
        Optional<PresaleToken> found = findByToken(token);
        found.ifPresent(t -> getEntityManager().refresh(t, LockModeType.PESSIMISTIC_WRITE));
        return found;
    }

    public Optional<PresaleToken> findUnusedByEmail(String email) {
        return find("email = ?1 and used = false order by createdAt desc", email).firstResultOptional();
    }

    public Optional<PresaleToken> findByOrderCode(String orderCode) {
        return find("orderCode", orderCode).firstResultOptional();
    }

    public List<PresaleToken> allNewestFirst() {
        return list("order by createdAt desc, id desc");
    }
}
