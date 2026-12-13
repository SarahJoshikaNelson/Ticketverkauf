package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import org.hibernate.SessionFactory;

/** Restores the seed data for the shared demo (and for tests). */
@ApplicationScoped
public class DemoDataService {

    private final SessionFactory sessionFactory;

    public DemoDataService(SessionFactory sessionFactory) {
        this.sessionFactory = sessionFactory;
    }

    /** Empties every table and re-runs {@code import.sql}: all bookings, mails and logins are lost. */
    public synchronized void reset() {
        sessionFactory.getSchemaManager().truncateMappedObjects();
    }
}
