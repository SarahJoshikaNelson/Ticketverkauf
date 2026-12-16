package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import org.hibernate.SessionFactory;

/** Resets the database to {@code import.sql}. Only used by tests (see {@code TestResetResource}). */
@ApplicationScoped
public class DatabaseResetService {

    private final SessionFactory sessionFactory;

    public DatabaseResetService(SessionFactory sessionFactory) {
        this.sessionFactory = sessionFactory;
    }

    /** Empties every table and re-runs {@code import.sql}: all bookings, mails and logins are lost. */
    public synchronized void reset() {
        sessionFactory.getSchemaManager().truncateMappedObjects();
    }
}
