package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepositoryBase;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.acme.ball.entity.SimulatedMail;

@ApplicationScoped
public class SimulatedMailRepository implements PanacheRepositoryBase<SimulatedMail, UUID> {

    /** Mails addressed by their own id (login links) or by the code of the order they belong to. */
    public List<SimulatedMail> findByIdsOrOrderCodes(Collection<UUID> ids, Collection<String> orderCodes) {
        if (ids.isEmpty() && orderCodes.isEmpty()) {
            return List.of();
        }
        return getEntityManager().createQuery("""
                select m from SimulatedMail m left join fetch m.order o
                where m.id in :ids or o.code in :codes
                order by m.createdAt""", SimulatedMail.class)
            // An empty IN list is not portable SQL, so pad it with a value that never matches.
            .setParameter("ids", ids.isEmpty() ? List.of(new UUID(0, 0)) : ids)
            .setParameter("codes", orderCodes.isEmpty() ? List.of("") : orderCodes)
            .getResultList();
    }
}
