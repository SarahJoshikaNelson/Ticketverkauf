package org.acme.ball.entity;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Single lock row (id {@value #ID}) for the Vorball stock: every new Vorball order row-locks it before
 * counting, so the availability check and the insert are one atomic step and nothing is oversold.
 * Created on first use (see {@code VorballOrderRepository.lockStock}).
 */
@Entity
@Table(name = "vorball_stock")
public class VorballStock extends PanacheEntityBase {

    public static final long ID = 1;

    @Id
    public Long id;
}
