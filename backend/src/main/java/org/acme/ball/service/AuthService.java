package org.acme.ball.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.acme.ball.config.BallConfig;
import org.acme.ball.dto.LoginRequest;
import org.acme.ball.dto.UserDto;
import org.acme.ball.entity.AppUser;
import org.acme.ball.entity.SentMail;
import org.acme.ball.entity.UserRole;
import org.acme.ball.repository.AppUserRepository;

/**
 * School login by e-mail link: a one-time link ({@code #login/<id>}) is mailed to an address of the
 * school domain, and opening it signs the user in. Only whoever can read that mailbox gets the link.
 */
@ApplicationScoped
public class AuthService {

    /** Any address of the school domain or one of its subdomains may request a login link. */
    private static final Pattern SCHOOL_EMAIL =
        Pattern.compile("^[^@\\s]+@(?:[a-z0-9-]+\\.)*htl-leonding\\.ac\\.at$", Pattern.CASE_INSENSITIVE);
    /** Two letters (department), two digits (enrollment year), four digits: {@code if220123@…}. */
    private static final Pattern STUDENT = Pattern.compile("^[a-z]{2}(\\d{2})\\d{4}@htl-leonding\\.ac\\.at$");
    /** {@code firstname.lastname@…}, hyphenated names allowed. */
    private static final Pattern TEACHER =
        Pattern.compile("^[a-z]+(?:-[a-z]+)*\\.[a-z]+(?:-[a-z]+)*@htl-leonding\\.ac\\.at$");

    public record Classification(UserRole role, boolean graduatingClass) {
    }

    private final AppUserRepository users;
    private final MailService mail;
    private final MailDeliveryService delivery;
    private final BallConfig config;

    public AuthService(AppUserRepository users, MailService mail, MailDeliveryService delivery, BallConfig config) {
        this.users = users;
        this.mail = mail;
        this.delivery = delivery;
        this.config = config;
    }

    /** Mails a login link. A failed mail rolls back, so no unusable link is left behind. */
    @Transactional
    public void requestLogin(LoginRequest req) {
        delivery.requireReady();
        String name = req == null || req.name() == null ? "" : req.name().trim();
        String email = req == null || req.email() == null ? "" : req.email().trim().toLowerCase(Locale.ROOT);
        if (name.isEmpty() || name.length() > 100 || email.length() > 180 || !SCHOOL_EMAIL.matcher(email).matches()) {
            throw ApiException.badRequest("INVALID_SCHOOL_EMAIL",
                "Bitte gib deinen Namen und deine Schul-E-Mail-Adresse (htl-leonding.ac.at) an.");
        }
        mail.sendLoginLink(name, email);
    }

    /** Consumes a login link and creates or updates the account. Each link works once. */
    @Transactional
    public UserDto confirmLogin(String mailId) {
        SentMail link = mail.findLoginMail(mailId)
            .orElseThrow(() -> ApiException.notFound("Anmeldelink nicht gefunden."));
        if (link.used) {
            throw ApiException.conflict("LOGIN_USED", "Anmeldelink bereits verwendet.");
        }
        link.used = true;

        AppUser user = users.findByEmail(link.email).orElseGet(AppUser::new);
        user.email = link.email;
        user.name = link.name;
        if (user.role != UserRole.ADMIN) {
            Classification c = classify(user.email);
            user.role = c.role();
            user.graduatingClass = c.graduatingClass();
        }
        user.lastLoginAt = Instant.now();
        if (user.id == null) {
            users.persist(user);
        }
        return new UserDto(user.name, user.email, user.role, user.graduatingClass);
    }

    /** The signed-in account for an e-mail address, required for orders in student mode. */
    public AppUser requireLoggedIn(String email) {
        return users.findLoggedIn(email).orElseThrow(() ->
            new ApiException(403, "LOGIN_REQUIRED", "Bitte melde dich zuerst mit deiner Schul-E-Mail an."));
    }

    public Classification classify(String email) {
        String normalized = email.trim().toLowerCase(Locale.ROOT);
        Matcher student = STUDENT.matcher(normalized);
        if (student.matches()) {
            return new Classification(UserRole.STUDENT,
                Integer.parseInt(student.group(1)) == config.graduatingEnrollmentYear());
        }
        if (TEACHER.matcher(normalized).matches()) {
            return new Classification(UserRole.TEACHER, false);
        }
        return new Classification(UserRole.GUEST, false);
    }
}
