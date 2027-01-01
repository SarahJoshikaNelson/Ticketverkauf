import { Component, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { BookingStore } from '../core/booking.store';
import { dateOnly, isFree, money, ticketSummary } from '../core/format';
import { InventoryStore } from '../core/inventory.store';
import { ModalService } from '../core/modal.service';
import { Order } from '../core/models';
import { SessionService } from '../core/session.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { StatusBadgeComponent } from './status-badge.component';

/**
 * "Meine Tickets": the HTL account's orders, or for guests all orders of their e-mail address once
 * they proved it with the code or link from their mailbox (or the order confirmation link) – nobody
 * can open someone else's tickets by typing an address. Until then: this browser's orders.
 */
@Component({
  selector: 'ball-account-page',
  imports: [HeaderComponent, FooterComponent, IconDirective, StatusBadgeComponent],
  host: { style: 'display: contents' },
  template: `
    <ball-header active="account" />
    <main class="container" id="main">
      <div class="page-head">
        <span class="eyebrow">Deine persönliche Startaufstellung</span>
        <h1>{{ user() ? 'Hallo, ' + firstName() + '.' : 'Meine Tickets.' }}</h1>
        <p>
          {{
            user()
              ? (user()!.accountType === 'guest' ? 'Gast' : 'HTL-Account') + ' · ' + user()!.email
              : 'Melde dich an, um alle deine Bestellungen und Tickets zu sehen.'
          }}
        </p>
        @if (user()) {
          <button class="text-link" (click)="logout()">Logout</button>
        }
      </div>

      @if (needsLink()) {
        <section class="panel code-panel" aria-live="polite">
          <h2>Bestätige deine E-Mail-Adresse.</h2>
          @if (linkSent()) {
            <p>
              Wir haben einen 6-stelligen Code an <strong>{{ user()!.email }}</strong> gesendet. Gib
              ihn hier ein (oder klick auf den Button in der E-Mail), dann erscheinen alle Tickets
              zu deiner E-Mail-Adresse. Schau auch im Spam-Ordner nach.
            </p>
            <form class="account-code-form" (submit)="submitCode($event)">
              <label class="field"
                ><span>Bestätigungscode</span
                ><input
                  class="code-input"
                  name="code"
                  required
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  pattern="\\s*\\d{3}\\s?\\d{3}\\s*"
                  maxlength="7"
                  placeholder="000000"
                  title="Der Code besteht aus 6 Ziffern."
              /></label>
              <button class="button" type="submit" [disabled]="busy()">
                {{ busy() ? 'Wird geprüft …' : 'Code bestätigen' }}
              </button>
            </form>
          } @else {
            <p>
              Damit nur du deine Tickets siehst, schicken wir dir einen Bestätigungscode an
              <strong>{{ user()!.email }}</strong>.
            </p>
          }
          <button class="text-link" (click)="sendLink()" [disabled]="busy()">
            {{ busy() ? 'Bitte warten …' : linkSent() ? 'Code erneut senden' : 'Code senden' }}
          </button>
          <p class="error" role="alert">{{ linkError() }}</p>
        </section>
      }
      <div class="orders-list">
        @if (!user()) {
          <div class="empty">
            <svg ballIcon="user"></svg>
            <p>
              Du bist nicht angemeldet.<br />Als Gast (Name + E-Mail) oder mit deinem HTL-Account
              siehst du hier alle deine Tickets.
            </p>
            <button class="button" (click)="modal.openLogin()">Login</button>
          </div>
        } @else if (visible() === null || !ready()) {
          <div class="empty">
            <svg ballIcon="ticket"></svg>
            <p>
              Deine Tickets konnten gerade nicht geladen werden.<br />Bitte versuche es in einem
              Moment erneut.
            </p>
            <a class="button" href="#tickets">Tickets auswählen</a>
          </div>
        } @else {
          @for (o of visible()!; track o.id) {
            <article class="order-card">
              <div>
                <span ballStatusBadge [status]="o.status" [method]="o.paymentMethod"></span>
                <h2>{{ ticketSummary(o) }}</h2>
                @if (o.printed) {
                  <p>inkl. gedruckter Ballkarten zum Abholen</p>
                }
                <p>{{ o.id }} · {{ o.name }}<br />{{ o.email }}</p>
                @if (o.paymentDueAt) {
                  <p class="small">
                    <strong>Zahlungsfrist: bis {{ dateOnly(o.paymentDueAt) }}</strong> – danach wird
                    die Reservierung automatisch storniert.
                  </p>
                }
                @if (o.tickets?.length) {
                  <p class="small ticket-numbers">
                    {{ o.tickets!.length }} {{ o.tickets!.length === 1 ? 'Ticket' : 'Tickets' }} mit
                    QR-Code bereit
                  </p>
                }
                @if (o.seats.length) {
                  <p class="muted">
                    @for (label of inventory.seatLabels(o.seats); track $index) {
                      @if (!$first) {
                        <br />
                      }
                      {{ label }}
                    }
                  </p>
                }
              </div>
              <div>
                <p>
                  <strong>{{ isFree(o) ? 'Gratis' : money(o.amount) }}</strong>
                </p>
                <a
                  class="button compact"
                  [class.light]="o.status !== 'email'"
                  [attr.href]="orderLink(o)"
                  >{{
                    o.status === 'email'
                      ? 'E-Mail bestätigen'
                      : o.status === 'paid'
                        ? 'Tickets ansehen'
                        : 'Details ansehen'
                  }}</a
                >
              </div>
            </article>
          } @empty {
            @if (!needsLink()) {
              <div class="empty">
                <svg ballIcon="ticket"></svg>
                <p>Du hast noch keine Tickets.</p>
                <a class="button" href="#tickets">Jetzt Tickets sichern</a>
              </div>
            }
          }
        }
      </div>
    </main>
    <ball-footer />
  `,
})
export class AccountPage {
  readonly inventory = inject(InventoryStore);
  readonly modal = inject(ModalService);
  readonly session = inject(SessionService);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly booking = inject(BookingStore);
  readonly user = this.session.user;

  /** Route-resolved: the account's orders ([] while a guest still has to confirm), or null on failure. */
  readonly orders = input.required<Order[] | null>();
  /** Guest with name + e-mail who has not clicked a link from the mailbox yet. */
  readonly needsLink = computed(
    () => !!this.user() && !this.auth.htlLoggedIn() && !this.auth.guestVerified(),
  );
  /** Orders loaded after the code was confirmed on this page (replaces the resolved list). */
  private readonly confirmed = signal<Order[] | null>(null);
  readonly visible = computed(() => this.confirmed() ?? this.orders());
  readonly linkSent = signal(false);
  readonly busy = signal(false);
  readonly linkError = signal('');

  constructor() {
    // An unconfirmed guest gets the login code right away (once per tab and address).
    afterNextRender(() => {
      const email = this.user()?.email;
      if (!this.needsLink() || !email) return;
      const key = 'ball-link-sent:' + email;
      if (sessionStorage.getItem(key)) {
        this.linkSent.set(true);
        return;
      }
      sessionStorage.setItem(key, '1');
      void this.sendLink();
    });
  }

  readonly ready = computed(() => this.inventory.data() !== null);
  readonly firstName = computed(() => (this.user()?.name ?? '').split(' ')[0]);
  readonly money = money;
  readonly isFree = isFree;
  readonly ticketSummary = ticketSummary;
  readonly dateOnly = dateOnly;

  orderLink(o: Order): string {
    return `#order/${encodeURIComponent(o.id)}${o.accessToken ? '?t=' + encodeURIComponent(o.accessToken) : ''}`;
  }

  async sendLink(): Promise<void> {
    await this.run(async () => {
      await this.auth.requestGuestLink();
      this.linkSent.set(true);
    });
  }

  /** The code from the mail confirms the address: from now on all its orders show here. */
  async submitCode(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const email = this.user()?.email;
    const input = (event.target as HTMLFormElement).elements.namedItem('code') as HTMLInputElement;
    if (!email) return;
    await this.run(async () => {
      await this.auth.verifyGuestCode(email, input.value);
      this.confirmed.set(await this.api.myOrders());
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.linkError.set('');
    try {
      await action();
    } catch (err) {
      const e = ApiError.from(err);
      this.linkError.set(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
    } finally {
      this.busy.set(false);
    }
  }

  /** Logout (HTL: also at Keycloak). */
  logout(): void {
    this.booking.logout();
    this.auth.logout();
  }
}
