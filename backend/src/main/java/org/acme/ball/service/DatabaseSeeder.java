package org.acme.ball.service;

import io.quarkus.arc.profile.UnlessBuildProfile;
import io.quarkus.logging.Log;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

/**
 * Dev mode and production: the database is the SQLite file {@code DB_FILE} with schema strategy
 * {@code update}, so orders survive restarts. Hibernate does not run {@code import.sql} in that mode, so
 * this seeds the base data (categories, halls, seats) once, when the database is still empty. Tests
 * rebuild their own database from {@code import.sql} on every start.
 */
@UnlessBuildProfile("test")
@ApplicationScoped
public class DatabaseSeeder {

    private final EntityManager em;

    public DatabaseSeeder(EntityManager em) {
        this.em = em;
    }

    @Transactional
    void onStart(@Observes StartupEvent event) {
        long categories = ((Number) em.createNativeQuery("select count(*) from ticket_category").getSingleResult())
            .longValue();
        if (categories > 0) {
            return;
        }
        List<String> statements = statements(readImportSql());
        statements.forEach(sql -> em.createNativeQuery(sql).executeUpdate());
        Log.infof("Datenbank war leer: %d Anweisungen aus import.sql ausgeführt", statements.size());
    }

    /** One statement per {@code ;}, without {@code --} comment lines. */
    static List<String> statements(String script) {
        StringBuilder withoutComments = new StringBuilder();
        script.lines().filter(l -> !l.strip().startsWith("--")).forEach(l -> withoutComments.append(l).append('\n'));
        return Arrays.stream(withoutComments.toString().split(";"))
            .map(String::strip).filter(s -> !s.isEmpty()).toList();
    }

    static String readImportSql() {
        try (InputStream in = DatabaseSeeder.class.getClassLoader().getResourceAsStream("import.sql")) {
            if (in == null) {
                throw new IllegalStateException("import.sql not found");
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
