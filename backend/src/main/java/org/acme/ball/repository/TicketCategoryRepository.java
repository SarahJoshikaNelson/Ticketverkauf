package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.acme.ball.entity.TicketCategory;
import org.acme.ball.entity.TicketType;

@ApplicationScoped
public class TicketCategoryRepository implements PanacheRepository<TicketCategory> {

    public Optional<TicketCategory> findByType(TicketType type) {
        return find("type", type).firstResultOptional();
    }

    /**
     * Loads the category with a row lock held until the transaction ends. Every order of this
     * category locks it first, so quota checks and the insert that follows cannot interleave.
     */
    public Optional<TicketCategory> findByTypeForUpdate(TicketType type) {
        return find("type", type).withLock(LockModeType.PESSIMISTIC_WRITE).firstResultOptional();
    }
}
