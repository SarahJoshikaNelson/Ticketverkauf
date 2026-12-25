package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * The sale mode chosen in the admin panel (single row, id {@value #ID}). Without the row the
 * configured default {@code ball.sale.mode} applies.
 */
@Entity
@Table(name = "sale_setting")
public class SaleSetting extends PanacheEntityBase {

    public static final long ID = 1;

    @Id
    public Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public SaleMode mode;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;
}
