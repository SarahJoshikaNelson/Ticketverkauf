package org.acme.ball.service;

import io.quarkus.arc.profile.IfBuildProfile;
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
 * Dev mode only ({@code mvn quarkus:dev}): the database is a file under {@code backend/data/} with
 * schema strategy {@code update}, so orders survive restarts and live reloads. Hibernate does not run
 * {@code import.sql} in that mode, so this seeds the base data (categories, halls, seats, ticket
 * counter) once, when the database is still empty. Tests and production keep the in-memory database
 * that is rebuilt from {@code import.sql} on every start.
 */
@IfBuildProfile("dev")
@ApplicationScoped
public class DevDatabaseSeeder {

    private final EntityManager em;

    public DevDatabaseSeeder(EntityManager em) {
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
        Log.infof("Dev-Datenbank war leer: %d Zeilen aus import.sql angelegt (backend/data/)", statements.size());
    }

    /** One statement per {@code ;}, without {@code --} comment lines. */
    static List<String> statements(String script) {
        StringBuilder withoutComments = new StringBuilder();
        script.lines().filter(l -> !l.strip().startsWith("--")).forEach(l -> withoutComments.append(l).append('\n'));
        return Arrays.stream(withoutComments.toString().split(";"))
            .map(String::strip).filter(s -> !s.isEmpty()).toList();
    }

    private static String readImportSql() {
        try (InputStream in = DevDatabaseSeeder.class.getClassLoader().getResourceAsStream("import.sql")) {
            if (in == null) {
                throw new IllegalStateException("import.sql not found");
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
