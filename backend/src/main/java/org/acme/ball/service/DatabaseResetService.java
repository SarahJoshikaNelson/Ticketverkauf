package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import java.util.List;

/** Resets the database to {@code import.sql}. Only used by tests (see {@code TestResetResource}). */
@ApplicationScoped
public class DatabaseResetService {

    private final EntityManager em;

    public DatabaseResetService(EntityManager em) {
        this.em = em;
    }

    /**
     * Empties every table and re-runs {@code import.sql}: all bookings, mails and logins are lost.
     * SQLite has no {@code TRUNCATE}, so every table is emptied with {@code DELETE}.
     */
    @Transactional
    public synchronized void reset() {
        @SuppressWarnings("unchecked")
        List<String> tables = em.createNativeQuery(
                "select name from sqlite_master where type = 'table' and name not like 'sqlite_%'")
            .getResultList();
        tables.forEach(table -> em.createNativeQuery("delete from \"" + table.replace("\"", "\"\"") + "\"")
            .executeUpdate());
        DatabaseSeeder.statements(DatabaseSeeder.readImportSql())
            .forEach(sql -> em.createNativeQuery(sql).executeUpdate());
        em.clear();
    }
}
