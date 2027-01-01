import {
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { AdminStore } from './core/admin.store';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './core/api.service';
import { BookingStore } from './core/booking.store';
import {
  dateTime,
  isFree,
  money,
  paymentMethodText,
  ticketSummary,
  typeLabel,
} from './core/format';
import { InventoryStore } from './core/inventory.store';
import { ModalService } from './core/modal.service';
import { PaymentMethod } from './core/models';
import { AuthService } from './core/auth.service';
import { ToastService } from './core/toast.service';
import { IconDirective } from './layout/icon.directive';
import { MEMORIES, PHOTO_CREDIT } from './pages/memories';
import { StatusBadgeComponent } from './pages/status-badge.component';

/** "Code erneut senden" waits this long (the server allows 3 codes per address in 10 minutes). */
const RESEND_COOLDOWN_SECONDS = 60;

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
          [class.split]="st.kind === 'login' && guestStep() === 'form'"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
        >
          <button class="modal-close" (click)="modal.close()" aria-label="Dialog schließen">
            <svg ballIcon="close"></svg>
          </button>
          @switch (st.kind) {
            @case ('login') {
              @if (guestStep() === 'form') {
                <span class="eyebrow">Dein Zugang</span>
                <h2 id="modal-title">Willkommen im <span class="serif">Team.</span></h2>
                <div class="choice-grid login-choice">
                  <div class="choice login-option guest-login">
                    <svg ballIcon="user"></svg>
                    <h3>Als Gast fortfahren</h3>
                    <p>
                      Ohne Konto und ohne Passwort – Tickets zum Normalpreis ({{
                        inventory.data() ? money(inventory.prices().standing) : '€ 28,00'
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
                          [value]="guestName()"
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
                          [value]="guestEmail()"
                      /></label>
                      <button class="button light full" type="submit" [disabled]="busy()">
                        {{ busy() ? 'Code wird gesendet …' : 'Code per E-Mail senden' }}
                      </button>
                      <div class="guest-hint">
                        <svg ballIcon="mail"></svg>
                        <span
                          >Wir senden dir einen Bestätigungscode an deine E-Mail-Adresse, um deinen
                          Gastzugang zu aktivieren.</span
                        >
                      </div>
                      @if (guestError()) {
                        <div class="error guest-error" role="alert">{{ guestError() }}</div>
                      }
                    </form>
                  </div>
                  <div class="choice login-option">
                    <svg ballIcon="shield"></svg>
                    <h3>Als HTL-Schüler:in anmelden</h3>
                    <p>
                      Mit deinem HTL-Leonding-Account anmelden und 1× vergünstigtes Schüler-Ticket
                      um
                      {{ inventory.data() ? money(inventory.prices().standingStudent) : '€ 26,00' }}
                      sichern (sowie Admin-Zugang für das Ballkomitee).
                    </p>
                    <button class="button full" (click)="loginWithKeycloak()" [disabled]="busy()">
                      Mit HTL-Account anmelden
                    </button>
                  </div>
                </div>
              } @else {
                <span class="eyebrow">Schritt 2 von 2 · E-Mail bestätigen</span>
                <h2 id="modal-title">Fast <span class="serif">geschafft!</span></h2>
                <p class="code-intro">
                  Wir haben einen 6-stelligen Code an <strong>{{ guestEmail() }}</strong> gesendet.
                  Bitte gib ihn hier ein, um fortzufahren.
                </p>
                <form class="guest-code-form" (submit)="submitCode($event)">
                  <label class="field"
                    ><span>Bestätigungscode</span
                    ><input
                      id="guest-code"
                      class="code-input"
                      name="code"
                      required
                      inputmode="numeric"
                      autocomplete="one-time-code"
                      pattern="\\s*\\d{3}\\s?\\d{3}\\s*"
                      maxlength="7"
                      placeholder="000000"
                      title="Der Code besteht aus 6 Ziffern."
                      [attr.aria-invalid]="guestError() ? 'true' : null"
                      aria-describedby="guest-code-error"
                  /></label>
                  <div id="guest-code-error" class="error guest-error" role="alert">
                    {{ guestError() }}
                  </div>
                  <button class="button full" type="submit" [disabled]="busy()">
                    {{ busy() ? 'Wird geprüft …' : 'Code bestätigen & einloggen' }}
                  </button>
                </form>
                <div class="code-actions">
                  <button
                    class="text-link"
                    type="button"
                    (click)="resendCode()"
                    [disabled]="busy() || cooldown() > 0"
                  >
                    {{
                      cooldown() > 0
                        ? 'Code erneut senden (' + cooldown() + ' s)'
                        : 'Code erneut senden'
                    }}</button><button class="text-link" type="button" (click)="changeEmail()">
                    E-Mail-Adresse ändern
                  </button>
                </div>
                <p class="code-spam">Keine E-Mail da? Schau auch im Spam-Ordner nach.</p>
              }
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
                    Das Fahrzeugmotiv ist eine eigene SVG-Grafik. Das Fahrzeug trägt kein
                    Markenlogo. Das bereitgestellte Moodboard dient als Stilreferenz; dessen
                    Fahrzeugfoto und Schriftdateien wurden nicht übernommen.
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
                  <p>Fotos vom Maturaball der HTL Leonding am 6. März 2026 © {{ photoCredit }}</p>
                  <p>
                    Der Titel „CARS“ wird ausschließlich typografisch im Automobil-Thema eingesetzt;
                    es werden keine Filmfiguren, Filmlogos oder Fahrzeugmarken verwendet. Die finale
                    Titel- und Veranstalterfreigabe steht noch aus.
                  </p>
                }
              </div>
            }
            @case ('admin-order') {
              @if (adminOrder(); as o) {
                <span class="eyebrow">Finanzteam · Bestellung</span>
                <h2 id="modal-title">{{ o.id }}</h2>
                <span ballStatusBadge [status]="o.status" [method]="o.paymentMethod"></span>
                <dl class="review-list">
                  <dt>Name / E-Mail</dt>
                  <dd>{{ o.name }}<br />{{ o.email }}</dd>
                  <dt>Tickets</dt>
                  <dd>{{ ticketSummary(o) }} · {{ money(o.amount - o.printFee) }}</dd>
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
                    @if (isFree(o)) {
                      <strong>{{ money(0) }} – gratis, nicht bezahlt</strong> (Komitee-Ticket ·
                      regulär {{ money(o.amount) }})
                    } @else {
                      <strong>{{ money(o.amount) }}</strong>
                      @if (o.printed) {
                        · inkl. gedruckter Ballkarten
                      }
                    }
                  </dd>
                  <dt>Bestellt</dt>
                  <dd>{{ dateTime(o.created) }}</dd>
                  @if (o.paidAt) {
                    <dt>{{ isFree(o) ? 'Freigegeben (gratis)' : 'Bezahlt' }}</dt>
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
                      @for (label of inventory.seatLabels(o.seats); track $index) {
                        @if (!$first) {
                          <br />
                        }
                        {{ label }}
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
                    ticketSummary(o)
                  }}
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
                <button
                  class="button light full"
                  style="margin-top:10px"
                  (click)="markPaid(o.id, 'committee')"
                  [disabled]="admin.busy()"
                >
                  Komitee (gratis)
                </button>
                <p class="small muted">
                  Komitee: Es wird nichts bezahlt, die Tickets kommen trotzdem per E-Mail. Zählt mit
                  0 € in den Einnahmen.
                </p>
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
            @case ('vorball-pay-confirm') {
              @if (vorballOrder(); as o) {
                <span class="eyebrow">Vorball · Zahlungsabgleich</span>
                <h2 id="modal-title">Überweisung eingegangen?</h2>
                <p>
                  Bitte am Kontoauszug prüfen: <strong>{{ money(o.totalAmount) }}</strong> mit dem
                  Verwendungszweck <strong class="mono">{{ o.payment?.purpose ?? o.id }}</strong>.
                </p>
                <dl class="review-list">
                  <dt>Name / E-Mail</dt>
                  <dd>{{ o.firstName }} {{ o.lastName }}<br />{{ o.email }}</dd>
                  <dt>Karten</dt>
                  <dd>{{ vorballCards(o) }}</dd>
                  <dt>Betrag</dt>
                  <dd>
                    <strong>{{ money(o.totalAmount) }}</strong>
                  </dd>
                  <dt>Bestellt</dt>
                  <dd>{{ dateTime(o.createdAt) }}</dd>
                </dl>
                <p class="small muted">
                  Danach bekommt <strong>{{ o.email }}</strong> die E-Mail „Zahlung erhalten – Karte
                  abholbereit an der HTL“. Vorball-Karten werden nur per Überweisung bezahlt.
                </p>
                <button
                  class="button full"
                  (click)="vorballMarkPaid(o.id)"
                  [disabled]="admin.vorballBusy()"
                >
                  Ja, Überweisung ist eingegangen
                </button>
              }
            }
            @case ('vorball-cancel-confirm') {
              @if (vorballOrder(); as o) {
                <span class="eyebrow">Vorball · Reservierung aufheben</span>
                <h2 id="modal-title">Vorball-Bestellung stornieren?</h2>
                <p>
                  Die Bestellung <strong class="mono">{{ o.id }}</strong> von
                  <strong>{{ o.firstName }} {{ o.lastName }}</strong> ({{ vorballCards(o) }}) wird
                  storniert, die Karten sind wieder frei.
                  @if (o.status === 'paid') {
                    Eine Rücküberweisung wird hier nicht ausgeführt.
                  }
                </p>
                <button
                  class="button full"
                  (click)="vorballCancel(o.id)"
                  [disabled]="admin.vorballBusy()"
                >
                  Ja, stornieren
                </button>
              }
            }
            @case ('memory') {
              @let photo = memories[st.index];
              <h2 class="photo-title" id="modal-title">{{ photo.title }}</h2>
              <img class="lightbox-image" [src]="photo.file" [alt]="photo.alt" />
              <p aria-live="polite">{{ photo.sub }} · © {{ photoCredit }}</p>
              <div class="photo-controls">
                <button class="button light compact" (click)="stepPhoto(-1)">Zurück</button>
                <button class="button light compact" (click)="stepPhoto(1)">Weiter</button>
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

  // Guest login: 'form' = name + e-mail, 'code' = 6-digit code from the mail.
  readonly guestStep = signal<'form' | 'code'>('form');
  readonly guestName = signal('');
  readonly guestEmail = signal('');
  readonly guestError = signal('');
  /** Seconds until "Code erneut senden" works again. */
  readonly cooldown = signal(0);
  private cooldownTimer: ReturnType<typeof setInterval> | undefined;
  private readonly injector = inject(Injector);
  readonly photoCredit = PHOTO_CREDIT;
  readonly memories = MEMORIES;
  readonly money = money;
  readonly typeLabel = typeLabel;
  readonly ticketSummary = ticketSummary;
  readonly dateTime = dateTime;
  readonly paymentMethodText = paymentMethodText;
  readonly isFree = isFree;

  // Typed views of the current dialog's payload.
  readonly legalTab = computed(() => {
    const s = this.modal.state();
    return s?.kind === 'legal' ? s.tab : 'privacy';
  });

  stepPhoto(step: -1 | 1) {
    const state = this.modal.state();
    if (state?.kind !== 'memory') return;
    const photo = this.memories[state.index];
    const start = state.albumOnly ? photo.albumStart : 0;
    const count = state.albumOnly ? photo.albumSize : this.memories.length;
    const index = start + ((state.index - start + step + count) % count);
    this.modal.state.set({ ...state, index });
  }

  readonly adminOrder = computed(() => {
    const s = this.modal.state();
    return s && 'id' in s ? this.admin.orders().find((o) => o.id === s.id) : undefined;
  });
  readonly vorballOrder = computed(() => {
    const s = this.modal.state();
    return s && 'id' in s ? this.admin.vorballOrders().find((o) => o.id === s.id) : undefined;
  });

  constructor() {
    // Each dialog opens fresh, as in the prototype.
    effect(() => {
      this.modal.state();
      untracked(() => {
        this.busy.set(false);
        this.guestStep.set('form');
        this.guestError.set('');
      });
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.cooldownTimer));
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
    if (
      this.modal.state()?.kind === 'memory' &&
      !event.altKey &&
      !event.metaKey &&
      !event.ctrlKey
    ) {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        this.stepPhoto(event.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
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

  /** Guest login, step 1: e-mails a 6-digit code, then the dialog asks for it. */
  async submitGuest(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email') ?? '').trim();
    if (!name || !email) return;
    this.guestName.set(name);
    this.guestEmail.set(email.toLowerCase());
    if (await this.sendCode()) {
      this.guestStep.set('code');
      this.focusCode();
    }
  }

  /** Guest login, step 2: the code signs the guest in; from the checkout the booking continues. */
  async submitCode(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    const input = (event.target as HTMLFormElement).elements.namedItem('code') as HTMLInputElement;
    const code = input.value.replace(/\s/g, '');
    this.busy.set(true);
    this.guestError.set('');
    try {
      await this.auth.verifyGuestCode(this.guestEmail(), code);
    } catch (err) {
      const e = ApiError.from(err);
      this.guestError.set(
        e.status === 0
          ? NETWORK_ERROR_MESSAGE
          : e.status === 401
            ? 'Falscher oder abgelaufener Code. Bitte versuche es erneut.'
            : e.message,
      );
      this.busy.set(false);
      input.select();
      return;
    }
    const checkout = this.modal.loginPurpose === 'checkout';
    this.booking.chooseGuest();
    this.modal.close();
    this.toast.show(`Angemeldet als ${this.guestName()}.`);
    if (checkout && this.booking.step() === 1) await this.booking.next();
  }

  async resendCode(): Promise<void> {
    if (this.cooldown() > 0) return;
    if (await this.sendCode()) {
      this.toast.show(`Neuer Code an ${this.guestEmail()} gesendet.`);
      this.focusCode();
    }
  }

  /** Back to name + e-mail (both stay filled in). */
  changeEmail(): void {
    this.guestError.set('');
    this.guestStep.set('form');
    afterNextRender(
      () => document.querySelector<HTMLInputElement>('#modal-root input[name=email]')?.select(),
      { injector: this.injector },
    );
  }

  /** Requests a code; errors (rate limit, mail down) show in the dialog. Starts the resend cooldown. */
  private async sendCode(): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.guestError.set('');
    try {
      await this.auth.requestGuestCode(this.guestName(), this.guestEmail());
      this.startCooldown();
      return true;
    } catch (err) {
      const e = ApiError.from(err);
      this.guestError.set(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private startCooldown(): void {
    clearInterval(this.cooldownTimer);
    this.cooldown.set(RESEND_COOLDOWN_SECONDS);
    this.cooldownTimer = setInterval(() => {
      this.cooldown.update((s) => Math.max(0, s - 1));
      if (this.cooldown() === 0) clearInterval(this.cooldownTimer);
    }, 1000);
  }

  private focusCode(): void {
    afterNextRender(() => document.getElementById('guest-code')?.focus(), {
      injector: this.injector,
    });
  }

  async markPaid(id: string, method: PaymentMethod): Promise<void> {
    if (await this.admin.markPaid(id, method)) this.modal.close();
  }

  async cancel(id: string): Promise<void> {
    if (await this.admin.cancel(id)) this.modal.close();
  }

  async vorballMarkPaid(id: string): Promise<void> {
    if (await this.admin.vorballMarkPaid(id)) this.modal.close();
  }

  async vorballCancel(id: string): Promise<void> {
    if (await this.admin.vorballCancel(id)) this.modal.close();
  }

  /** `1 × Vorball-Ticket + 2 × Empire-Saison-Ticket` */
  vorballCards(o: { quantityEvent: number; quantitySeason: number }): string {
    return [
      o.quantityEvent ? `${o.quantityEvent} × Vorball-Ticket` : '',
      o.quantitySeason ? `${o.quantitySeason} × Empire-Saison-Ticket` : '',
    ]
      .filter(Boolean)
      .join(' + ');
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
