package org.acme.ball.repository;

import io.quarkus.hibernate.orm.panache.PanacheRepositoryBase;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.UUID;
import org.acme.ball.entity.SentMail;

@ApplicationScoped
public class SentMailRepository implements PanacheRepositoryBase<SentMail, UUID> {
}
