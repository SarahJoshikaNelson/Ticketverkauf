import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { AdminStore } from './core/admin.store';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './core/api.service';
import { BookingStore } from './core/booking.store';
import { dateTime, money, paymentMethodText, typeLabel } from './core/format';
import { InventoryStore } from './core/inventory.store';
import { ModalService } from './core/modal.service';
import { PaymentMethod } from './core/models';
import { AuthService } from './core/auth.service';
import { ToastService } from './core/toast.service';
import { IconDirective } from './layout/icon.directive';
import { MEMORIES } from './pages/memories';
import { StatusBadgeComponent } from './pages/status-badge.component';

/**
 * Every dialog of the prototype, rendered into #modal-root. All markup stays in this one template so
 * that `.modal>…` child selectors from the prototype CSS keep matching (no component wrappers).
 */
@Component({
  selector: 'ball-modal-host',
  imports: [IconDirective, StatusBadgeComponent],
  host: { style: 'display: contents', '(document:keydown)': 'onKeydown($event)' },
  template: `
    @if (modal.state(); as st) {
      <div class="modal-overlay" (click)="onOverlayClick($event)">
        <section
          class="modal"
          [class.wide]="modal.wide()"
          [class.split]="st.kind === 'login'"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
        >
          <button class="modal-close" (click)="modal.close()" aria-label="Dialog schließen">
            <svg ballIcon="close"></svg>
          </button>
          @switch (st.kind) {
            @case ('login') {
              <span class="eyebrow">Dein Zugang</span>
              <h2 id="modal-title">Willkommen im <span class="serif">Team.</span></h2>
              <div class="choice-grid login-choice">
                <div class="choice login-option guest-login">
                  <svg ballIcon="user"></svg>
                  <h3>Als Gast fortfahren</h3>
                  <p>
                    Ohne Konto und ohne Passwort – Tickets zum Normalpreis ({{
                      inventory.data() ? money(inventory.prices().standing) : '€ 25,00'
                    }}).
                  </p>
                  <form class="guest-form" (submit)="submitGuest($event)">
                    <label class="field"
                      ><span>Vor- und Nachname</span
                      ><input
                        name="name"
                        required
                        maxlength="100"
                        autocomplete="name"
                        placeholder="Dein vollständiger Name"
                    /></label>
                    <label class="field"
                      ><span>E-Mail-Adresse</span
                      ><input
                        name="email"
                        type="email"
                        required
                        maxlength="180"
                        autocomplete="email"
                        placeholder="du@example.at"
                    /></label>
                    <button class="button light full" type="submit">Weiter als Gast</button>
                  </form>
                </div>
                <div class="choice login-option">
                  <svg ballIcon="shield"></svg>
                  <h3>Als HTL-Schüler:in anmelden</h3>
                  <p>
                    Mit deinem HTL-Leonding-Account anmelden und 1× vergünstigtes Schüler-Ticket um
                    {{
                      inventory.data() ? money(inventory.prices().standingStudent) : '€ 23,00'
                    }}
                    sichern (sowie Admin-Zugang für das Ballkomitee).
                  </p>
                  <button class="button full" (click)="loginWithKeycloak()" [disabled]="busy()">
                    Mit HTL-Account anmelden
                  </button>
                </div>
              </div>
            }
            @case ('legal') {
              <span class="eyebrow">Transparent bis ins Detail</span>
              <h2 id="modal-title">
                {{ legalTab() === 'privacy' ? 'Datenschutzhinweise.' : 'Impressum & Bildrechte.' }}
              </h2>
              <div class="legal-content">
                @if (legalTab() === 'privacy') {
                  <h3>Welche Daten wir speichern</h3>
                  <p>
                    Für deine Bestellung speichern wir deinen Namen, deine E-Mail-Adresse, die
                    gewählten Tickets und Sitzplätze sowie den Zahlungsstatus. Bei einer Anmeldung
                    mit Schul-E-Mail speichern wir zusätzlich Name, Adresse und Zeitpunkt der
                    Anmeldung.
                  </p>
                  <h3>Wofür</h3>
                  <p>
                    Die Daten dienen ausschließlich der Abwicklung des Ticketverkaufs:
                    Reservierungsbestätigung, Rechnung, Zuordnung deiner Überweisung, Versand der
                    Eintrittskarten und Einlasskontrolle. Die E-Mails werden über Gmail (Google)
                    versendet. Es gibt kein Tracking und keine Weitergabe zu Werbezwecken.
                  </p>
                  <h3>In deinem Browser</h3>
                  <p>
                    Deine Anmeldung und die Bestellnummern deiner Buchungen werden im lokalen
                    Speicher dieses Browsers abgelegt, damit du sie unter „Meine Tickets“
                    wiederfindest.
                  </p>
                  <h3>Kontakt</h3>
                  <p>
                    Fragen zu deinen Daten, Auskunft oder Löschung: Maturaballkomitee der HTL
                    Leonding.
                  </p>
                } @else {
                  <h3>Veranstalter</h3>
                  <p>
                    Maturaballkomitee der HTL Leonding. Die
                    <a
                      href="https://www.htl-leonding.at/"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-link"
                      >Schulhomepage</a
                    >
                    ist extern verlinkt.
                  </p>
                  <h3>Eigene Gestaltung</h3>
                  <p>
                    Fahrzeugmotiv und Ballillustrationen sind eigene SVG-Grafiken. Das Fahrzeug
                    trägt kein Markenlogo. Das bereitgestellte Moodboard dient als Stilreferenz;
                    dessen Fahrzeugfoto und Schriftdateien wurden nicht übernommen.
                  </p>
                  <h3>Schriften</h3>
                  <p>
                    Anton und Poppins werden lokal eingebunden. Beide stehen unter der SIL Open Font
                    License 1.1.
                    <a href="assets/Anton-OFL.txt" target="_blank" rel="noopener" class="text-link"
                      >Lizenz Anton</a
                    >
                    ·
                    <a
                      href="assets/Poppins-OFL.txt"
                      target="_blank"
                      rel="noopener"
                      class="text-link"
                      >Lizenz Poppins</a
                    >. Die geschwungenen Akzente verwenden Telma von Fontshare unter der
                    <a href="assets/Telma-FFL.txt" target="_blank" rel="noopener" class="text-link"
                      >ITF Free Font License</a
                    >.
                  </p>
                  <h3>Ballfotos &amp; Namen</h3>
                  <p>
                    Es werden keine echten Fotos des letzten Balls verwendet. Vor dem Einsetzen sind
                    die Nutzungsrechte, Bildnachweise und die erforderlichen Freigaben für
                    Personenaufnahmen zu klären. Der Titel „CARS“ wird ausschließlich typografisch
                    im Automobil-Thema eingesetzt; es werden keine Filmfiguren, Filmlogos oder
                    Fahrzeugmarken verwendet. Die finale Titel- und Veranstalterfreigabe steht noch
                    aus.
                  </p>
                }
              </div>
            }
            @case ('admin-order') {
              @if (adminOrder(); as o) {
                <span class="eyebrow">Finanzteam · Bestellung</span>
                <h2 id="modal-title">{{ o.id }}</h2>
                <span ballStatusBadge [status]="o.status"></span>
                <dl class="review-list">
                  <dt>Name / E-Mail</dt>
                  <dd>{{ o.name }}<br />{{ o.email }}</dd>
                  <dt>Tickets</dt>
                  <dd>
                    {{ o.qty }} × {{ typeLabel(o.type) }} · {{ money(o.amount - o.printFee) }}
                  </dd>
                  <dt>Gedruckte Ballkarten</dt>
                  <dd>
                    {{
                      o.printed
                        ? 'Ja, ' + o.qty + ' Stück zum Abholen (+ ' + money(o.printFee) + ')'
                        : 'Nein, nur digital'
                    }}
                  </dd>
                  <dt>Gesamtbetrag</dt>
                  <dd>
                    <strong>{{ money(o.amount) }}</strong>
                    @if (o.printed) {
                      · inkl. gedruckter Ballkarten
                    }
                  </dd>
                  <dt>Bestellt</dt>
                  <dd>{{ dateTime(o.created) }}</dd>
                  @if (o.paidAt) {
                    <dt>Bezahlt</dt>
                    <dd>
                      {{ dateTime(o.paidAt) }}
                      @if (o.paymentMethod) {
                        · {{ paymentMethodText[o.paymentMethod] }}
                      }
                    </dd>
                  }
                  @if (o.seats.length) {
                    <dt>Plätze</dt>
                    <dd>
                      @for (s of o.seats; track $index) {
                        @if (!$first) {
                          <br />
                        }
                        {{ inventory.seatLabel(s) }}
                      }
                    </dd>
                  }
                  <dt>Zugang</dt>
                  <dd>{{ o.mode === 'student' ? 'Schülerkonto' : 'Gast' }}</dd>
                  @if (o.tickets?.length) {
                    <dt>Ticket-Nummern</dt>
                    <dd>
                      @for (t of o.tickets; track t.ticketNumber) {
                        @if (!$first) {
                          <br />
                        }
                        <strong class="mono">{{ t.ticketNumber }}</strong>
                        @if (t.seatLabel) {
                          · {{ t.seatLabel }}
                        }
                      }
                    </dd>
                  }
                </dl>
                @if (o.status === 'email') {
                  <div class="notice">
                    Die Kundin bzw. der Kunde hat die Reservierung noch nicht per E-Mail-Link
                    bestätigt. Eine unbestätigte Reservierung kann nicht als bezahlt markiert
                    werden.
                  </div>
                }
                @if (o.status === 'payment') {
                  <button
                    class="button full"
                    (click)="modal.open({ kind: 'payment-confirm', id: o.id })"
                  >
                    Zahlung bestätigen
                  </button>
                }
                @if (o.status === 'paid') {
                  <div class="notice green">
                    Die Zahlung ist bestätigt. Die Eintrittskarten wurden per E-Mail verschickt.
                    @if (o.printed) {
                      Gedruckte Ballkarten bei Abholung aushändigen.
                    }
                  </div>
                }
                @if (o.status !== 'cancelled') {
                  <button
                    class="button light full"
                    style="margin-top:12px"
                    (click)="modal.open({ kind: 'cancel-confirm', id: o.id })"
                  >
                    Stornieren
                  </button>
                } @else {
                  <div class="notice">
                    Diese Buchung wurde storniert. Ihre Plätze sind freigegeben.
                  </div>
                }
              }
            }
            @case ('payment-confirm') {
              @if (adminOrder(); as o) {
                <span class="eyebrow">Zahlungsabgleich</span>
                <h2 id="modal-title">Zahlung bestätigen?</h2>
                <p>
                  Bestellung <strong>{{ o.id }}</strong> von <strong>{{ o.name }}</strong> ({{
                    o.qty
                  }}
                  × {{ typeLabel(o.type) }}
                  @if (o.printed) {
                    , inkl. gedruckter Ballkarten
                  }
                  ) über <strong>{{ money(o.amount) }}</strong> als bezahlt markieren? Danach erhält
                  <strong>{{ o.email }}</strong> automatisch die digitalen Eintrittskarten mit
                  QR-Codes.
                </p>
                <p class="small muted">Wie wurde bezahlt?</p>
                <button
                  class="button full"
                  (click)="markPaid(o.id, 'transfer')"
                  [disabled]="admin.busy()"
                >
                  Überweisung eingegangen
                </button>
                <button
                  class="button light full"
                  style="margin-top:10px"
                  (click)="markPaid(o.id, 'cash')"
                  [disabled]="admin.busy()"
                >
                  Bar bezahlt
                </button>
              }
            }
            @case ('cancel-confirm') {
              @if (adminOrder(); as o) {
                <span class="eyebrow">Reservierung aufheben</span>
                <h2 id="modal-title">Buchung stornieren?</h2>
                <p>
                  Die Buchung <strong>{{ o.id }}</strong> wird storniert. Ihre Plätze werden wieder
                  freigegeben.
                  @if (o.status === 'paid') {
                    Eine mögliche Rückzahlung wird hier nicht ausgeführt.
                  }
                </p>
                <button class="button full" (click)="cancel(o.id)" [disabled]="admin.busy()">
                  Ja, stornieren
                </button>
              }
            }
            @case ('memory') {
              @let i = memoryIndex();
              <h2 id="modal-title">{{ memories[i].title }}</h2>
              <img
                class="lightbox-image"
                [src]="'assets/' + memories[i].file"
                alt="Eigene Ballillustration als Fotoplatzhalter"
              />
              <p>
                Illustrationsvorschau · Hier folgt ein freigegebenes Foto des letzten Maturaballs
                mit Bildnachweis.
              </p>
              <div style="display:flex;gap:10px">
                <button
                  class="button light compact"
                  (click)="modal.open({ kind: 'memory', index: (i + 2) % 3 })"
                >
                  Vorheriges Motiv</button
                ><button
                  class="button light compact"
                  (click)="modal.open({ kind: 'memory', index: (i + 1) % 3 })"
                >
                  Nächstes Motiv
                </button>
              </div>
            }
          }
        </section>
      </div>
    }
  `,
})
export class ModalHostComponent {
  readonly modal = inject(ModalService);
  readonly admin = inject(AdminStore);
  readonly inventory = inject(InventoryStore);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly booking = inject(BookingStore);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly busy = signal(false);
  readonly memories = MEMORIES;
  readonly money = money;
  readonly typeLabel = typeLabel;
  readonly dateTime = dateTime;
  readonly paymentMethodText = paymentMethodText;

  // Typed views of the current dialog's payload.
  readonly legalTab = computed(() => {
    const s = this.modal.state();
    return s?.kind === 'legal' ? s.tab : 'privacy';
  });
  readonly memoryIndex = computed(() => {
    const s = this.modal.state();
    return s?.kind === 'memory' ? s.index : 0;
  });
  readonly adminOrder = computed(() => {
    const s = this.modal.state();
    return s && 'id' in s ? this.admin.orders().find((o) => o.id === s.id) : undefined;
  });

  constructor() {
    // Each dialog opens fresh, as in the prototype.
    effect(() => {
      this.modal.state();
      untracked(() => {
        this.busy.set(false);
      });
    });
  }

  onOverlayClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal-overlay')) this.modal.close();
  }

  /** Escape closes; Tab is trapped inside the open dialog. */
  onKeydown(event: KeyboardEvent): void {
    if (!this.modal.state()) return;
    if (event.key === 'Escape') {
      this.modal.close();
      return;
    }
    if (event.key !== 'Tab') return;
    const root = document.getElementById('modal-root');
    const nodes = [
      ...(root?.querySelectorAll<HTMLElement>(
        'button:not(:disabled),a[href],input,select,[tabindex="0"]',
      ) ?? []),
    ].filter((x) => !x.hidden);
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  /** To the Keycloak login; from the checkout the booking continues in step 2 afterwards. */
  async loginWithKeycloak(): Promise<void> {
    this.busy.set(true);
    // From the checkout: back to the ticket selection afterwards, now with the student price.
    if (this.modal.loginPurpose === 'checkout') await this.booking.loginForCheckout(1);
    else await this.auth.login(location.hash || '#home');
  }

  /**
   * "Weiter als Gast": signs in with name + e-mail (no account, no password). From the checkout the
   * booking continues with both filled in.
   */
  async submitGuest(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email') ?? '').trim();
    if (!name || !email) return;
    const checkout = this.modal.loginPurpose === 'checkout';
    this.auth.continueAsGuest(name, email);
    this.booking.chooseGuest();
    this.modal.close();
    this.toast.show(`Angemeldet als ${name}.`);
    if (checkout && this.booking.step() === 1) await this.booking.next();
  }

  async markPaid(id: string, method: PaymentMethod): Promise<void> {
    if (await this.admin.markPaid(id, method)) this.modal.close();
  }

  async cancel(id: string): Promise<void> {
    if (await this.admin.cancel(id)) this.modal.close();
  }

  /** Runs a request with the dialog's buttons disabled; reports failures in the toast. */
  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      const e = ApiError.from(err);
      this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
    } finally {
      this.busy.set(false);
    }
  }
}
