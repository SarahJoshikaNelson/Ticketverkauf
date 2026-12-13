package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
import org.acme.ball.entity.BallTable;

@ApplicationScoped
public class BallTableRepository implements PanacheRepository<BallTable> {

    /** Hall names, ordered by their 0-based index. */
    public List<String> hallNames() {
        return getEntityManager()
            .createQuery("select t.hallName from BallTable t group by t.hallIndex, t.hallName order by t.hallIndex",
                String.class)
            .getResultList();
    }

    public int maxTableNumber() {
        return getEntityManager()
            .createQuery("select coalesce(max(t.tableNumber), 0) from BallTable t", Integer.class)
            .getSingleResult();
    }
}
