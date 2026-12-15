package org.acme.ball.service;

import io.quarkus.logging.Log;
import io.quarkus.mailer.Mail;
import io.quarkus.mailer.reactive.ReactiveMailer;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import java.time.Duration;
import java.util.Optional;
import java.util.Set;
import org.acme.ball.config.BallConfig;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * Sends e-mails through Gmail SMTP with the credentials from {@code GMAIL_USER} and
 * {@code GMAIL_APP_PASSWORD} (environment or {@code backend/.env}). Sending is synchronous: the
 * caller learns whether the mail went out and can undo its step if not. Nothing is simulated: if
 * the credentials are missing or rejected, the request fails with a clear error.
 */
@ApplicationScoped
public class MailDeliveryService {

    private static final Duration TIMEOUT = Duration.ofSeconds(30);
    /** Values that only mark where the real password goes. */
    private static final Set<String> PLACEHOLDERS = Set.of("...", "xxxxxxxxxxxxxxxx", "abcdabcdabcdabcd");

    private final ReactiveMailer mailer;
    private final Optional<String> user;
    private final Optional<String> password;
    private final String senderName;

    public MailDeliveryService(ReactiveMailer mailer, BallConfig config,
                               @ConfigProperty(name = "quarkus.mailer.username") Optional<String> user,
                               @ConfigProperty(name = "quarkus.mailer.password") Optional<String> password) {
        this.mailer = mailer;
        this.user = user.map(String::trim).filter(s -> !s.isEmpty());
        this.password = password.map(String::trim).filter(s -> !s.isEmpty() && !PLACEHOLDERS.contains(s));
        this.senderName = config.mail().senderName().replace("\"", "");
    }

    void logStatus(@Observes StartupEvent event) {
        if (ready()) {
            Log.infof("E-Mail-Versand aktiv: Absender %s über Gmail SMTP", user.get());
        } else {
            Log.warn(missingConfigHint() + " Bestellungen und Anmeldungen schlagen fehl, bis das gesetzt ist.");
        }
    }

    public boolean ready() {
        return user.isPresent() && password.isPresent();
    }

    /** Fails fast (before anything is booked) when the credentials are missing. */
    public void requireReady() {
        if (!ready()) {
            Log.warn(missingConfigHint());
            throw new MailDeliveryException(503, "MAIL_NOT_CONFIGURED",
                "Der E-Mail-Versand ist nicht eingerichtet (GMAIL_USER/GMAIL_APP_PASSWORD fehlen). "
                    + "Deshalb kann gerade nichts bestellt werden. Bitte versuche es später erneut.", null);
        }
    }

    /**
     * Sends the mail and waits for the SMTP server to accept it.
     *
     * @throws MailDeliveryException if the credentials are missing or the server rejects the mail
     */
    public void send(String to, MailTemplates.Content content) {
        requireReady();
        Mail mail = Mail.withHtml(to, content.subject(), content.html())
            .setText(content.text())
            .setFrom(senderName + " <" + user.get() + ">");
        content.images().forEach(img ->
            mail.addInlineAttachment(img.name(), img.png(), "image/png", "<" + img.contentId() + ">"));
        try {
            mailer.send(mail).await().atMost(TIMEOUT);
            Log.infof("E-Mail '%s' an %s versendet", content.subject(), to);
        } catch (RuntimeException e) {
            boolean auth = isAuthFailure(e);
            Log.errorf(e, "E-Mail '%s' an %s konnte nicht versendet werden.%s", content.subject(), to,
                auth ? " Gmail hat die Anmeldung abgelehnt: GMAIL_USER und GMAIL_APP_PASSWORD in backend/.env "
                    + "prüfen (App-Passwort, nicht das normale Gmail-Passwort)." : "");
            throw new MailDeliveryException(auth ? 503 : 502, auth ? "MAIL_AUTH_FAILED" : "MAIL_FAILED",
                auth
                    ? "Der E-Mail-Versand ist falsch eingerichtet (Gmail lehnt das App-Passwort ab). "
                        + "Deshalb kann gerade nichts bestellt werden. Bitte versuche es später erneut."
                    : "Die E-Mail an " + to + " konnte nicht versendet werden. Bitte prüfe die Adresse "
                        + "oder versuche es in ein paar Minuten erneut.", e);
        }
    }

    private static boolean isAuthFailure(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            String m = String.valueOf(t.getMessage());
            if (m.contains("535") || m.contains("534") || m.contains("Username and Password not accepted")
                || m.toLowerCase().contains("authentication")) {
                return true;
            }
        }
        return false;
    }

    private String missingConfigHint() {
        return "E-Mail-Versand NICHT eingerichtet: "
            + (user.isEmpty() ? "GMAIL_USER fehlt. " : "")
            + (password.isEmpty() ? "GMAIL_APP_PASSWORD fehlt oder ist noch ein Platzhalter. " : "")
            + "Trage die Werte in backend/.env ein (siehe backend/.env.example) und starte das Backend neu.";
    }
}
