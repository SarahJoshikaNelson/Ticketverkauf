package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepository;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.acme.ball.entity.VorballOrder;
import org.acme.ball.entity.VorballOrderStatus;
import org.acme.ball.entity.VorballStock;

@ApplicationScoped
public class VorballOrderRepository implements PanacheRepository<VorballOrder> {

    public Optional<VorballOrder> findByCode(String code) {
        return find("referenceCode", code).firstResultOptional();
    }

    public Optional<VorballOrder> findByCodeForUpdate(String code) {
        return find("referenceCode", code).withLock(LockModeType.PESSIMISTIC_WRITE).firstResultOptional();
    }

    public Optional<VorballOrder> findByIdempotencyKey(String key) {
        return find("idempotencyKey", key).firstResultOptional();
    }

    public boolean existsByCode(String code) {
        return count("referenceCode", code) > 0;
    }

    /**
     * Row-locks the stock row until the transaction ends (creates it once if missing, e.g. in an
     * existing dev database or after a test reset).
     */
    public void lockStock() {
        var em = getEntityManager();
        if (em.find(VorballStock.class, VorballStock.ID, LockModeType.PESSIMISTIC_WRITE) != null) {
            return;
        }
        try {
            QuarkusTransaction.requiringNew().run(() -> {
                VorballStock row = new VorballStock();
                row.id = VorballStock.ID;
                getEntityManager().persist(row);
            });
        } catch (RuntimeException e) {
            // created by a parallel request meanwhile (duplicate key); the lock below decides
        }
        if (em.find(VorballStock.class, VorballStock.ID, LockModeType.PESSIMISTIC_WRITE) == null) {
            throw new IllegalStateException("vorball_stock row missing");
        }
    }

    /** Event / season cards held by non-cancelled orders: {@code [event, season]}. */
    public long[] heldQuantities() {
        Object[] row = getEntityManager().createQuery(
                "select coalesce(sum(o.quantityEvent), 0), coalesce(sum(o.quantitySeason), 0) from VorballOrder o "
                    + "where o.status <> :cancelled", Object[].class)
            .setParameter("cancelled", VorballOrderStatus.CANCELLED)
            .getSingleResult();
        return new long[] {((Number) row[0]).longValue(), ((Number) row[1]).longValue()};
    }

    /**
     * Newest first; {@code query} matches name, e-mail, reference code or the whole Verwendungszweck
     * ("Vorname Nachname VORBALL-…", as it appears on the bank statement), case-insensitive.
     */
    public List<VorballOrder> search(String query, VorballOrderStatus status) {
        String q = query == null ? "" : query.strip().toLowerCase(Locale.ROOT);
        StringBuilder where = new StringBuilder("1 = 1");
        var params = new java.util.HashMap<String, Object>();
        if (!q.isEmpty()) {
            where.append(" and (lower(concat(firstName, ' ', lastName)) like :q or lower(email) like :q"
                + " or lower(referenceCode) like :q"
                + " or lower(concat(firstName, ' ', lastName, ' ', referenceCode)) like :q)");
            params.put("q", "%" + q + "%");
        }
        if (status != null) {
            where.append(" and status = :status");
            params.put("status", status);
        }
        return list(where + " order by createdAt desc, id desc", params);
    }

    public List<VorballOrder> awaitingPayment() {
        return list("status", VorballOrderStatus.AWAITING_PAYMENT);
    }
}
