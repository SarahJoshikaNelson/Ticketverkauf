import { Location } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { dateOnly, money, timeOnly } from '../core/format';
import { ModalService } from '../core/modal.service';
import { SessionService } from '../core/session.service';
import { ToastService } from '../core/toast.service';
import { VORBALL_PICKUP_HINT, VORBALL_PICKUP_SHORT, VorballStore } from '../core/vorball.store';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';

/**
 * Vorball am Empire (`#vorball`): a separate shop next to the Maturaball. Two kinds of physical
 * cards (Vorball-Ticket, Empire-Saison-Ticket) with live stock and a short form. After ordering the
 * page asks to confirm the e-mail address (link in the first mail); the confirmed order then shows the
 * reference code, bank transfer details and the pickup reminder. No login needed.
 */
@Component({
  selector: 'ball-vorball-page',
  imports: [HeaderComponent, FooterComponent, IconDirective],
  host: { style: 'display: contents' },
  template: `
    <ball-header active="vorball" />
    <main class="container" id="main">
      <div class="page-head vorball-head">
        <span class="vorball-badge"
          ><svg ballIcon="calendar"></svg> Vorball · {{ day() }} im {{ vorball.venue() }}</span
        >
        <h1>
          Vorglühen <span class="serif">im {{ vorball.venue() }}.</span>
        </h1>
        <p>
          Der Vorball ist ein eigenes Event – <strong>nicht der Maturaball</strong>. Karten für den
          Maturaball findest du unter
          <a class="text-link" href="#tickets">Tickets &amp; Sitzplätze</a>.
        </p>
        <div class="notice vorball-notice" role="note">
          <svg ballIcon="info"></svg><span>{{ pickupHint }}</span>
        </div>
      </div>
      @if (vorball.confirmError(); as err) {
        <div class="notice vorball-confirm-error" role="alert">
          <svg ballIcon="info"></svg><span>{{ err }}</span>
        </div>
      }
      @if (!vorball.availability()) {
        <div class="empty vorball-empty">
          Die Vorball-Karten konnten gerade nicht geladen werden.<br /><button
            class="text-link"
            (click)="vorball.load()"
          >
            Erneut versuchen
          </button>
        </div>
      } @else if (vorball.lastOrder(); as o) {
        @if (o.status === 'awaiting_email') {
          <section class="panel status-card vorball-confirmation vorball-awaiting-email">
            <div class="success-icon"><svg ballIcon="mail"></svg></div>
            <span class="eyebrow"
              >Vorball-Reservierung · {{ vorball.dayMonth() }} im {{ vorball.venue() }}</span
            >
            <h1>Fast geschafft, {{ o.firstName }}!</h1>
            <p>
              Wir haben dir an <strong>{{ o.email }}</strong> einen Bestätigungslink geschickt.
              Klick ihn an – erst dann ist deine Reservierung
              <strong class="mono vorball-ref">{{ o.id }}</strong> verbindlich und du bekommst die
              Zahlungsinformationen.
            </p>
            <div class="notice" role="status">
              <svg ballIcon="clock"></svg>
              Bitte bestätige
              {{ o.confirmBy ? 'bis ' + time(o.confirmBy) + ' Uhr' : 'innerhalb einer Stunde' }} –
              sonst wird die Reservierung automatisch storniert und die Karten sind wieder frei.
              Keine E-Mail da? Bitte auch im Spam-Ordner nachsehen.
            </div>
            <div class="cart vorball-cart">
              @if (o.quantityEvent > 0) {
                <div class="cart-row">
                  <span class="cart-label"
                    >{{ o.quantityEvent }} × Vorball-Ticket ({{ vorball.dayMonth() }})</span
                  ><span class="cart-price">{{ money(o.unitPriceEvent * o.quantityEvent) }}</span>
                </div>
              }
              @if (o.quantitySeason > 0) {
                <div class="cart-row">
                  <span class="cart-label">{{ o.quantitySeason }} × Empire-Saison-Ticket</span
                  ><span class="cart-price">{{ money(o.unitPriceSeason * o.quantitySeason) }}</span>
                </div>
              }
              <div class="cart-row vorball-cart-total">
                <span class="cart-label">Gesamt</span
                ><span class="cart-price">{{ money(o.totalAmount) }}</span>
              </div>
            </div>
            <button class="button light" (click)="vorball.newOrder()">
              Weitere Karten reservieren
            </button>
          </section>
        } @else {
          <section class="panel status-card vorball-confirmation">
            <div class="success-icon"><svg ballIcon="check"></svg></div>
            <span class="eyebrow"
              >Vorball-Reservierung · {{ vorball.dayMonth() }} im {{ vorball.venue() }}</span
            >
            <h1>Danke, {{ o.firstName }}!</h1>
            <p>
              Deine E-Mail-Adresse ist bestätigt, die Reservierung ist verbindlich. Deine
              Reservierungsnummer:
              <strong class="mono vorball-ref">{{ o.id }}</strong>. Alle Infos haben wir dir an
              <strong>{{ o.email }}</strong> geschickt (bitte auch im Spam-Ordner nachsehen).
            </p>
            <div class="cart vorball-cart">
              @if (o.quantityEvent > 0) {
                <div class="cart-row">
                  <span class="cart-label"
                    >{{ o.quantityEvent }} × Vorball-Ticket ({{ vorball.dayMonth() }})</span
                  ><span class="cart-price">{{ money(o.unitPriceEvent * o.quantityEvent) }}</span>
                </div>
              }
              @if (o.quantitySeason > 0) {
                <div class="cart-row">
                  <span class="cart-label">{{ o.quantitySeason }} × Empire-Saison-Ticket</span
                  ><span class="cart-price">{{ money(o.unitPriceSeason * o.quantitySeason) }}</span>
                </div>
              }
              <div class="cart-row vorball-cart-total">
                <span class="cart-label">Gesamt</span
                ><span class="cart-price">{{ money(o.totalAmount) }}</span>
              </div>
            </div>
            @if (o.payment; as p) {
              <h3>Überweisung</h3>
              <dl class="review-list">
                <dt>Empfänger</dt>
                <dd class="copy-row">
                  <span>{{ p.recipient }}</span><button
                    type="button"
                    class="copy-btn"
                    [class.done]="copied() === 'recipient'"
                    (click)="copy('recipient', p.recipient)"
                    aria-label="Empfänger kopieren"
                  >
                    {{ copied() === 'recipient' ? 'Kopiert ✓' : 'Kopieren' }}
                  </button>
                </dd>
                <dt>IBAN</dt>
                <dd class="copy-row">
                  <span class="mono">{{ ibanGroups(p.iban) }}</span><button
                    type="button"
                    class="copy-btn"
                    [class.done]="copied() === 'iban'"
                    (click)="copy('iban', p.iban)"
                    aria-label="IBAN kopieren"
                  >
                    {{ copied() === 'iban' ? 'Kopiert ✓' : 'Kopieren' }}
                  </button>
                </dd>
                <dt>BIC</dt>
                <dd class="copy-row">
                  <span class="mono">{{ p.bic }}</span><button
                    type="button"
                    class="copy-btn"
                    [class.done]="copied() === 'bic'"
                    (click)="copy('bic', p.bic)"
                    aria-label="BIC kopieren"
                  >
                    {{ copied() === 'bic' ? 'Kopiert ✓' : 'Kopieren' }}
                  </button>
                </dd>
                <dt>Betrag</dt>
                <dd class="copy-row">
                  <span>{{ money(p.amount) }}</span><button
                    type="button"
                    class="copy-btn"
                    [class.done]="copied() === 'amount'"
                    (click)="copy('amount', p.amount.toFixed(2).replace('.', ','))"
                    aria-label="Betrag kopieren"
                  >
                    {{ copied() === 'amount' ? 'Kopiert ✓' : 'Kopieren' }}
                  </button>
                </dd>
                <dt>Verwendungszweck</dt>
                <dd class="copy-row">
                  <strong>{{ p.purpose }}</strong><button
                    type="button"
                    class="copy-btn"
                    [class.done]="copied() === 'purpose'"
                    (click)="copy('purpose', p.purpose)"
                    aria-label="Verwendungszweck kopieren"
                  >
                    {{ copied() === 'purpose' ? 'Kopiert ✓' : 'Kopieren' }}
                  </button>
                </dd>
                @if (o.paymentDueAt) {
                  <dt>Zahlbar bis</dt>
                  <dd>{{ dateOnly(o.paymentDueAt) }}</dd>
                }
              </dl>
              <div class="notice">
                <svg ballIcon="wallet"></svg> Bitte überweise bis
                {{ o.paymentDueAt ? dateOnly(o.paymentDueAt) : 'zum Fälligkeitsdatum' }} und gib den
                Verwendungszweck genau so an. Nicht rechtzeitig bezahlte Reservierungen werden
                automatisch storniert.
              </div>
            }
            <div class="notice vorball-notice">
              <svg ballIcon="ticket"></svg
              ><span
                ><strong>{{ pickupShort }}</strong>
                Sobald deine Überweisung da ist, bekommst du eine E-Mail und kannst deine Karten an
                der HTL abholen. Bitte bring die Reservierungsnummer mit.
              </span>
            </div>
            <button class="button light" (click)="vorball.newOrder()">
              Weitere Karten reservieren
            </button>
          </section>
        }
      } @else {
        <div class="booking-layout vorball-layout">
          <div class="booking-content">
            <section class="panel">
              <h2>Welche Karten möchtest du?</h2>
              <p class="small muted combine-hint">
                Beide Arten in einer Bestellung kombinierbar – bis zu
                {{ vorball.maxPerOrder() }} Karten insgesamt.
              </p>
              @if (vorball.conflict(); as msg) {
                <div class="notice" role="alert"><svg ballIcon="info"></svg> {{ msg }}</div>
              }
              <div class="choice-grid ticket-kinds">
                @for (c of vorball.categories(); track c.type) {
                  <div
                    class="choice ticket-kind"
                    [class.selected]="vorball.qty()[c.type] > 0"
                    [class.sold-out]="c.remaining === 0"
                  >
                    <svg [ballIcon]="c.type === 'event' ? 'ticket' : 'calendar'"></svg>
                    <h3>
                      {{ c.name }}
                      {{ c.type === 'event' ? '(' + vorball.dayMonth() + ')' : '(1× Eintritt)' }}
                    </h3>
                    <p>{{ c.description }}</p>
                    <strong>{{ money(c.price) }}</strong>
                    <small class="student-price">Physische Karte · Abholung an der HTL</small>
                    <span class="ticket-availability" [class.sold-out]="c.remaining === 0">
                      @if (c.remaining === 0) {
                        Ausverkauft
                      } @else {
                        <b>{{ c.remaining }}</b>&nbsp;/ {{ c.capacity }} verfügbar
                      }
                    </span>
                    <div class="kind-action">
                      <span [id]="'vb-qty-' + c.type">Anzahl</span>
                      <div
                        class="quantity"
                        role="group"
                        [attr.aria-labelledby]="'vb-qty-' + c.type"
                      >
                        <button
                          (click)="vorball.change(c.type, -1)"
                          [attr.aria-label]="'Eine Karte weniger: ' + c.name"
                          [disabled]="vorball.qty()[c.type] === 0"
                        >
                          −</button
                        ><span aria-live="polite">{{ vorball.qty()[c.type] }}</span
                        ><button
                          (click)="vorball.change(c.type, 1)"
                          [attr.aria-label]="'Eine Karte mehr: ' + c.name"
                          [disabled]="vorball.qty()[c.type] >= vorball.max(c.type)"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                }
              </div>
            </section>
            <section class="panel vorball-form-panel">
              <h2>Deine Daten</h2>
              <form id="vorball-form" (submit)="submit($event)">
                <div class="form-grid">
                  <label class="field"
                    ><span>Vorname</span
                    ><input
                      name="firstName"
                      autocomplete="given-name"
                      [value]="prefill().first"
                      required
                      maxlength="60"
                  /></label>
                  <label class="field"
                    ><span>Nachname</span
                    ><input
                      name="lastName"
                      autocomplete="family-name"
                      [value]="prefill().last"
                      required
                      maxlength="60"
                  /></label>
                </div>
                <label class="field"
                  ><span>E-Mail-Adresse</span
                  ><input
                    name="email"
                    type="email"
                    autocomplete="email"
                    [value]="prefill().email"
                    placeholder="du@example.at"
                    required
                    maxlength="180"
                  /><small
                    >Hierher schicken wir den Bestätigungslink, danach Zahlungsdaten und
                    Abholinfo.</small
                  ></label
                >
                <label class="check-field"
                  ><input name="consent" type="checkbox" required /><span
                    >Ich habe die
                    <button type="button" (click)="modal.open({ kind: 'legal', tab: 'privacy' })">
                      Datenschutzhinweise
                    </button>
                    gelesen und bin mit der Verarbeitung meiner Angaben für die Vorball-Reservierung
                    einverstanden.</span
                  ></label
                >
              </form>
            </section>
          </div>
          <aside class="summary" aria-label="Deine Vorball-Auswahl">
            <span class="eyebrow">Vorball · {{ vorball.dayMonth() }} · {{ vorball.venue() }}</span>
            <h2>Deine Auswahl.</h2>
            <div class="cart" aria-live="polite">
              @if (vorball.quantity() === 0) {
                <p class="cart-empty">Noch keine Karten gewählt.</p>
              }
              @for (c of vorball.categories(); track c.type) {
                @if (vorball.qty()[c.type] > 0) {
                  <div class="cart-row">
                    <span class="cart-label">{{ vorball.qty()[c.type] }} × {{ c.name }}</span
                    ><span class="cart-price">{{ money(c.price * vorball.qty()[c.type]) }}</span>
                  </div>
                }
              }
            </div>
            <div class="summary-total">
              <span>Gesamt</span><strong>{{ money(vorball.total()) }}</strong>
            </div>
            <button
              class="button yellow full"
              type="submit"
              form="vorball-form"
              [disabled]="vorball.busy() || vorball.quantity() === 0"
            >
              {{
                vorball.busy()
                  ? 'Wird reserviert …'
                  : vorball.quantity() === 0
                    ? 'Wähle mindestens 1 Karte'
                    : 'Verbindlich reservieren'
              }}
            </button>
            <p>
              <svg ballIcon="wallet"></svg> Bezahlung nur per Überweisung, innerhalb von
              {{ vorball.availability()?.paymentDeadlineDays ?? 7 }} Tagen.
            </p>
            <p><svg ballIcon="ticket"></svg> {{ pickupShort }}</p>
          </aside>
        </div>
      }
    </main>
    <ball-footer />
  `,
})
export class VorballPage {
  readonly vorball = inject(VorballStore);
  readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);
  private readonly user = inject(SessionService).user;

  readonly money = money;
  readonly dateOnly = dateOnly;
  readonly time = timeOnly;
  readonly pickupHint = VORBALL_PICKUP_HINT;
  readonly pickupShort = VORBALL_PICKUP_SHORT;
  readonly copied = signal<string | null>(null);
  private copyTimer: ReturnType<typeof setTimeout> | undefined;

  /** `27. Februar` */
  readonly day = computed(() => {
    const iso = this.vorball.availability()?.date ?? '2027-02-27';
    return new Intl.DateTimeFormat('de-AT', {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(iso + 'T12:00:00Z'));
  });

  /** Signed-in buyers get their name and e-mail filled in (last word = last name). */
  readonly prefill = computed(() => {
    const u = this.user();
    const parts = (u?.name ?? '').trim().split(/\s+/).filter(Boolean);
    return {
      first: parts.length > 1 ? parts.slice(0, -1).join(' ') : (parts[0] ?? ''),
      last: parts.length > 1 ? parts[parts.length - 1] : '',
      email: u?.email ?? '',
    };
  });

  constructor() {
    // The confirmation link was handled by the resolver: drop its token from the address bar (after
    // the router has written the URL), so it is not shared by accident.
    if (inject(ActivatedRoute).snapshot.queryParamMap.has('confirm')) {
      const location = inject(Location);
      setTimeout(() => location.replaceState('/vorball'));
    }
    // Keep the counters fresh while the page is open.
    const poll = setInterval(() => {
      if (!this.vorball.busy() && !this.vorball.lastOrder()) void this.vorball.load();
    }, 15_000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(poll);
      clearTimeout(this.copyTimer);
    });
  }

  submit(event: SubmitEvent): void {
    event.preventDefault();
    if (this.vorball.quantity() === 0) {
      this.toast.show('Bitte wähle mindestens eine Karte.');
      return;
    }
    const form = new FormData(event.target as HTMLFormElement);
    void this.vorball.placeOrder(
      String(form.get('firstName') ?? ''),
      String(form.get('lastName') ?? ''),
      String(form.get('email') ?? ''),
      form.get('consent') === 'on',
    );
  }

  ibanGroups(iban: string): string {
    return iban.replace(/\s/g, '').replace(/(.{4})(?!$)/g, '$1 ');
  }

  async copy(key: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(key);
      this.toast.show('Kopiert!');
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.copied.set(null), 1600);
    } catch {
      this.toast.show('Kopieren nicht möglich. Bitte manuell markieren.');
    }
  }
}
