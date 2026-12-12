package org.acme.ball.domain;

/** A simulated e-mail. Nothing is actually sent; the demo inbox displays these. */
public class DemoMail {

    public final String id;
    public final MailKind kind;
    public final String email;
    public final String name;
    public final String orderId;
    public final String created;
    public boolean used;

    public DemoMail(String id, MailKind kind, String email, String name, String orderId, String created) {
        this.id = id;
        this.kind = kind;
        this.email = email;
        this.name = name;
        this.orderId = orderId;
        this.created = created;
    }
}
