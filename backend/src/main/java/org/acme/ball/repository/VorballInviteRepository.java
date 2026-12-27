package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.acme.ball.entity.VorballInvite;

@ApplicationScoped
public class VorballInviteRepository implements PanacheRepository<VorballInvite> {

    public Optional<VorballInvite> findByToken(String token) {
        return find("token", token).firstResultOptional();
    }

    /** With a row lock (re-read under the lock), so two parallel orders cannot both use one link. */
    public Optional<VorballInvite> findByTokenForUpdate(String token) {
        Optional<VorballInvite> found = findByToken(token);
        found.ifPresent(t -> getEntityManager().refresh(t, LockModeType.PESSIMISTIC_WRITE));
        return found;
    }

    public Optional<VorballInvite> findUnusedByEmail(String email) {
        return find("email = ?1 and used = false order by createdAt desc", email).firstResultOptional();
    }

    public Optional<VorballInvite> findByOrderCode(String orderCode) {
        return find("orderCode", orderCode).firstResultOptional();
    }

    public List<VorballInvite> allNewestFirst() {
        return list("order by createdAt desc, id desc");
    }
}
