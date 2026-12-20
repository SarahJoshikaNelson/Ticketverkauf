import { Component, DestroyRef, computed, inject } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { BookingStore } from '../core/booking.store';
import { ConfigStore } from '../core/config.store';
import { money, seatGroups, ticketSummary, typeLabel } from '../core/format';
import { InventoryStore } from '../core/inventory.store';
import { ModalService } from '../core/modal.service';
import { SessionService } from '../core/session.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { availabilityView } from './availability';
import { AvailabilityOverviewComponent } from './availability-overview.component';

@Component({
  selector: 'ball-booking-page',
  imports: [HeaderComponent, FooterComponent, IconDirective, AvailabilityOverviewComponent],
  host: { style: 'display: contents' },
  template: `
    <ball-header active="tickets" />
    @if (!ready()) {
      <main id="main" class="container section">
        <div class="empty">
          Die Ticketdaten konnten gerade nicht geladen werden.<br /><button
            class="text-link"
            (click)="inventory.load()"
          >
            Erneut versuchen
          </button>
        </div>
      </main>
    } @else {
      <main class="container" id="main">
        <div class="page-head">
          <span class="eyebrow">Dein Ticket zur Zielgeraden</span>
          <h1>Wir sehen uns <span class="serif">im Palais.</span></h1>
          <p>Such dir deinen Platz aus. Den Rest erledigen wir Schritt für Schritt.</p>
          <ball-availability-overview />
          @if (config.presaleMessage(); as msg) {
            <div class="notice presale-notice" role="status">
              <svg ballIcon="calendar"></svg> {{ msg }}
            </div>
          }
        </div>
        <div class="steps" aria-label="Buchungsfortschritt">
          @for (name of stepNames; track name; let i = $index) {
            <div
              class="step"
              [class.active]="step() === i + 1"
              [class.complete]="step() > i + 1"
              [attr.aria-current]="step() === i + 1 ? 'step' : null"
            >
              <span>{{ step() > i + 1 ? '✓' : i + 1 }}</span>{{ name }}
            </div>
          }
        </div>
        <div class="booking-layout">
          <div class="booking-content">
            @if (step() > 1 && booking.holdUntil() !== null) {
              <div
                class="notice hold-timer"
                [class.soon]="booking.holdRemainingMs() <= 60_000"
                role="timer"
                aria-live="off"
              >
                <svg ballIcon="clock"></svg
                ><span
                  >Deine Plätze sind für <strong>{{ booking.holdLabel() }}</strong> Min.
                  reserviert.</span
                >
              </div>
            }
            @switch (step()) {
              @case (1) {
                <section class="panel">
                  <h2>Wie möchtest du mitfeiern?</h2>
                  <p class="small muted combine-hint">
                    Kombiniere frei: Standard-Tickets und Sitzplätze landen in
                    <strong>einer gemeinsamen Bestellung</strong> – bis zu
                    {{ inventory.maxPerOrder() }} Tickets insgesamt.
                  </p>
                  <div class="choice-grid ticket-kinds">
                    <div
                      class="choice ticket-kind"
                      [class.selected]="d().standingQty > 0"
                      [class.sold-out]="a.remaining('standing') === 0"
                    >
                      <svg ballIcon="ticket"></svg>
                      <h3>{{ typeLabel('standing') }}</h3>
                      <p>Ohne reservierten Sitzplatz.</p>
                      <strong>{{ money(inventory.prices().standing) }}</strong>
                      <small class="student-price"
                        >HTL-Schüler:innen: 1 Ticket um
                        {{ money(inventory.prices().standingStudent) }}</small
                      >
                      <span
                        class="ticket-availability"
                        [class.sold-out]="a.remaining('standing') === 0"
                      >
                        @if (a.remaining('standing') === 0) {
                          Ausverkauft
                        } @else {
                          Noch <b>{{ a.count('standing') }}</b>
                          {{ a.unitLabel('standing', a.remaining('standing')) }} verfügbar
                        }
                      </span>
                      <div class="kind-action">
                        <span id="standing-qty-label">Anzahl</span>
                        <div class="quantity" role="group" aria-labelledby="standing-qty-label">
                          <button
                            (click)="booking.changeQty(-1)"
                            aria-label="Ein Standard-Ticket weniger"
                            [disabled]="d().standingQty === 0"
                          >
                            −</button
                          ><span aria-live="polite">{{ d().standingQty }}</span
                          ><button
                            (click)="booking.changeQty(1)"
                            aria-label="Ein Standard-Ticket mehr"
                            [disabled]="d().standingQty >= booking.maxStanding()"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                    <div
                      class="choice ticket-kind"
                      [class.selected]="d().seats.length > 0"
                      [class.sold-out]="a.remaining('seated') === 0"
                    >
                      <svg ballIcon="seat"></svg>
                      <h3>{{ typeLabel('seated') }}</h3>
                      <p>Mit eigenem Platz im Saal deiner Wahl.</p>
                      <strong>{{ money(inventory.prices().seated) }}</strong>
                      <small class="student-price">pro Platz, inklusive Eintritt</small>
                      <span
                        class="ticket-availability"
                        [class.sold-out]="a.remaining('seated') === 0"
                      >
                        @if (a.remaining('seated') === 0) {
                          Ausverkauft
                        } @else {
                          Noch <b>{{ a.count('seated') }}</b>
                          {{ a.unitLabel('seated', a.remaining('seated')) }} verfügbar
                        }
                      </span>
                      <div class="kind-action">
                        <span aria-live="polite">{{
                          d().seats.length === 0
                            ? 'Noch kein Platz gewählt'
                            : d().seats.length === 1
                              ? '1 Platz gewählt'
                              : d().seats.length + ' Plätze gewählt'
                        }}</span>
                        @if (a.remaining('seated') > 0) {
                          <button class="text-link" type="button" (click)="scrollToPlan()">
                            Im Saalplan wählen
                          </button>
                        }
                      </div>
                    </div>
                  </div>
                  <p class="availability-note">
                    Aktuelle Verfügbarkeit. Offene Reservierungen sind bereits abgezogen; deine
                    Auswahl wird erst beim Absenden reserviert.
                  </p>
                  @if (booking.conflict(); as msg) {
                    <div class="notice booking-conflict" role="alert">
                      <svg ballIcon="info"></svg> {{ msg }}
                    </div>
                  }
                  @if (d().standingQty > a.remaining('standing')) {
                    <p class="error" role="status">
                      Für diese Anzahl sind nicht mehr genügend Standard-Tickets verfügbar. Bitte
                      passe deine Auswahl an.
                    </p>
                  }
                  @if (d().mode === 'student' && auth.loggedIn()) {
                    @if (auth.studentDiscountAvailable()) {
                      <label class="check-field student-ticket"
                        ><input
                          type="checkbox"
                          [checked]="d().studentDiscount"
                          (change)="booking.setStudentDiscount(checked($event))"
                        /><span
                          ><strong
                            >1 × HTL-Schüler-Ticket um
                            {{ money(inventory.prices().standingStudent) }}</strong
                          >
                          statt {{ money(inventory.prices().standing) }} – einmal pro HTL-Account,
                          gilt für ein Standard-Ticket. Weitere Tickets kosten den regulären
                          Preis.</span
                        ></label
                      >
                    } @else {
                      <p class="note-line">
                        <svg ballIcon="info"></svg> Dein vergünstigtes HTL-Schüler-Ticket ist
                        bereits gebucht – weitere Tickets kosten den regulären Preis.
                      </p>
                    }
                  }
                  <div class="seat-section" id="seat-plan">
                    <h3>Sitzplätze wählen <span class="optional">optional</span></h3>
                    <p class="small muted">
                      Tippe auf freie Plätze, um sie zu deiner Bestellung hinzuzufügen – nochmal
                      tippen entfernt sie wieder.
                    </p>
                    <div class="hall-tabs" aria-label="Saal wählen">
                      @for (name of inventory.halls(); track name; let i = $index) {
                        <button
                          class="pill"
                          [class.active]="d().hall === i"
                          (click)="booking.setHall(i)"
                          [attr.aria-pressed]="d().hall === i"
                        >
                          {{ name }}
                          <span class="hall-remaining"
                            >{{ inventory.remaining('seated', i) }} frei</span
                          >
                        </button>
                      }
                    </div>
                    <p class="hall-availability" role="status">
                      {{ inventory.halls()[d().hall] }}:
                      <strong
                        >{{ inventory.remaining('seated', d().hall) }} von
                        {{ inventory.seatsPerHall() }} Sitzplätzen</strong
                      >
                      noch verfügbar.
                    </p>
                    <div class="hall-plan">
                      <div class="stage">Tanzfläche / Bühne</div>
                      <div class="tables">
                        @for (table of inventory.tables(); track table) {
                          <div class="table-wrap">
                            <div class="seat-table">
                              <span>Tisch {{ table }}</span>
                              @for (seat of inventory.seatNumbers(); track seat) {
                                <button
                                  class="seat-btn"
                                  [class.selected]="isSelected(table, seat)"
                                  (click)="booking.toggleSeat(table, seat)"
                                  [disabled]="isOccupied(table, seat)"
                                  [attr.aria-pressed]="isSelected(table, seat)"
                                  [attr.aria-label]="seatAria(table, seat)"
                                >
                                  {{ seat }}
                                </button>
                              }
                            </div>
                          </div>
                        }
                      </div>
                      <div class="seat-legend">
                        <span><i></i>Frei</span><span><i class="selected"></i>Deine Auswahl</span
                        ><span><i class="occupied"></i>Belegt</span>
                      </div>
                    </div>
                    <p class="note-line">
                      <svg ballIcon="info"></svg> Bis zu {{ inventory.maxPerOrder() }} Tickets pro
                      Bestellung (Standard-Tickets und Sitzplätze zusammen), auch in verschiedenen
                      Sälen.
                    </p>
                  </div>
                </section>
              }
              @case (2) {
                <section class="panel">
                  <h2>Schön, dass du dabei bist.</h2>
                  @if (student()) {
                    <p class="small muted">
                      Du bestellst als HTL-Schüler:in – Name und E-Mail kommen aus deinem
                      HTL-Account.
                    </p>
                  } @else if (user()) {
                    <p class="small muted">
                      Du bestellst als Gast – Name und E-Mail sind schon ausgefüllt, die Tickets
                      findest du unter „Meine Tickets“.
                    </p>
                  } @else {
                    <p class="small muted">
                      Du bestellst ohne Konto.
                      <button class="text-link" (click)="modal.openLogin('checkout')">
                        Anmelden</button
                      >, um deine Tickets unter „Meine Tickets“ zu sammeln.
                    </p>
                  }
                  @if (d().mode === 'student' && !user()) {
                    <div class="notice">
                      Bitte melde dich mit deinem HTL-Account an. Du kommst danach direkt hierher
                      zurück.
                    </div>
                    <button class="button full" (click)="booking.loginForCheckout()">
                      <svg ballIcon="shield"></svg> Als HTL-Schüler anmelden
                    </button>
                  } @else {
                    <form id="contact-form" (submit)="submitContact($event)">
                      <div class="form-grid">
                        <label class="field"
                          ><span>Vor- und Nachname</span
                          ><input
                            name="name"
                            autocomplete="name"
                            [value]="d().name"
                            (input)="booking.updateField('name', value($event))"
                            placeholder="Dein vollständiger Name"
                            required
                            maxlength="100"
                        /></label>
                        <label class="field"
                          ><span>{{ student() ? 'Schul-E-Mail' : 'E-Mail-Adresse' }}</span
                          ><input
                            name="email"
                            type="email"
                            autocomplete="email"
                            [value]="d().email"
                            (input)="booking.updateField('email', value($event))"
                            placeholder="du@example.at"
                            required
                            maxlength="180"
                            [attr.readonly]="user() ? '' : null"
                        /></label>
                      </div>
                      <label class="check-field"
                        ><input
                          name="consent"
                          type="checkbox"
                          required
                          [checked]="d().consent"
                          (change)="booking.updateField('consent', checked($event))"
                        /><span
                          >Ich habe die
                          <button
                            type="button"
                            (click)="modal.open({ kind: 'legal', tab: 'privacy' })"
                          >
                            Datenschutzhinweise
                          </button>
                          gelesen und bin mit der Verarbeitung meiner Angaben für den Ticketkauf
                          einverstanden.</span
                        ></label
                      >
                      <div class="notice">
                        <svg ballIcon="mail"></svg> Du bekommst gleich eine E-Mail mit einem
                        Bestätigungslink. Erst nach deiner Bestätigung ist die Reservierung
                        verbindlich und du erhältst die Rechnung.
                      </div>
                    </form>
                  }
                </section>
                <button class="back-link" (click)="booking.back()">Zurück zur Ticketauswahl</button>
              }
              @default {
                <section class="panel">
                  <h2>Alles auf Start?</h2>
                  <p class="small muted">
                    Bitte überprüfe deine Angaben, bevor du verbindlich reservierst.
                  </p>
                  <dl class="review-list">
                    <dt>Name</dt>
                    <dd>{{ d().name }}</dd>
                    <dt>{{ student() ? 'Schul-E-Mail' : 'E-Mail-Adresse' }}</dt>
                    <dd>{{ d().email }}</dd>
                    <dt>Zugang</dt>
                    <dd>{{ student() ? 'Schülerkonto' : 'Gastbuchung' }}</dd>
                    <dt>Tickets</dt>
                    <dd>
                      {{
                        ticketSummary({ standingQty: d().standingQty, seatedQty: d().seats.length })
                      }}
                    </dd>
                    @if (d().seats.length) {
                      <dt>Deine Plätze</dt>
                      <dd>
                        @for (s of d().seats; track $index) {
                          @if (!$first) {
                            <br />
                          }
                          {{ inventory.seatLabel(s) }}
                        }
                      </dd>
                    }
                  </dl>
                  <h3 style="margin:28px 0 6px">
                    Möchtest du zusätzlich gedruckte Ballkarten zum Abholen?
                  </h3>
                  <p class="small muted">
                    Deine digitalen Tickets mit QR-Code bekommst du in jedem Fall per E-Mail.
                  </p>
                  <div class="choice-grid" role="radiogroup" aria-label="Gedruckte Ballkarten">
                    <button
                      class="choice"
                      role="radio"
                      [class.selected]="d().printed === false"
                      [attr.aria-checked]="d().printed === false"
                      (click)="booking.setPrinted(false)"
                    >
                      <svg ballIcon="mail"></svg>
                      <h3>Nur digital</h3>
                      <p>Tickets mit QR-Code per E-Mail.</p>
                      <strong>+ {{ money(0) }}</strong>
                    </button>
                    <button
                      class="choice"
                      role="radio"
                      [class.selected]="d().printed === true"
                      [attr.aria-checked]="d().printed === true"
                      (click)="booking.setPrinted(true)"
                    >
                      <svg ballIcon="ticket"></svg>
                      <h3>Digital + gedruckt</h3>
                      <p>Zusätzlich gedruckte Ballkarten zum Abholen bei unserem Ticketverkauf.</p>
                      <strong>+ {{ money(inventory.printedTicketFee()) }} pro Ticket</strong>
                    </button>
                  </div>
                  <div class="notice">
                    <svg ballIcon="calendar"></svg>
                    <strong
                      >Zahlungsfrist für Überweisungen: {{ config.deadlineDays() }} Tage ab
                      Reservierung</strong
                    >
                    – bei einer Reservierung heute also bis {{ config.dueDateIfReservedNow() }}.
                    Nicht rechtzeitig bezahlte Reservierungen werden automatisch storniert.
                  </div>
                  <div class="notice">
                    <svg ballIcon="wallet"></svg> Bezahlen kannst du nach der Bestätigung per
                    Überweisung (IBAN oder GiroCode) oder bar bei unserem Ticketverkauf.
                  </div>
                  <div class="notice">
                    <svg ballIcon="mail"></svg> Nach dem Absenden bekommst du eine E-Mail an
                    <strong>{{ d().email }}</strong>. Bitte bestätige darin deine Reservierung.
                  </div>
                </section>
                <button class="back-link" (click)="booking.back()">Angaben bearbeiten</button>
              }
            }
          </div>
          <aside class="summary" aria-label="Deine Buchungsübersicht">
            <span class="eyebrow">Dein Boxenstopp</span>
            <h2>Dein Abend beginnt hier.</h2>
            <span class="summary-badge" [class.discount]="booking.studentTicketActive()">
              <svg [ballIcon]="d().mode === 'student' ? 'shield' : 'user'"></svg>{{ modeBadge() }}
            </span>
            <div
              class="cart"
              [class.editable]="step() === 1"
              aria-label="Warenkorb"
              aria-live="polite"
            >
              @if (booking.quantity() === 0) {
                <p class="cart-empty">
                  Noch keine Tickets gewählt. Wähle Standard-Tickets, Sitzplätze oder beides.
                </p>
              }
              @if (d().standingQty > 0) {
                <div class="cart-group">
                  <div class="cart-row cart-head">
                    <span class="cart-label">{{ typeLabel('standing') }}</span>
                    @if (step() === 1) {
                      <span class="cart-stepper" role="group" aria-label="Anzahl Standard-Tickets">
                        <button
                          type="button"
                          (click)="booking.changeQty(-1)"
                          aria-label="Ein Standard-Ticket weniger"
                        >
                          −</button
                        ><span class="cart-stepper-value">{{ d().standingQty }}</span
                        ><button
                          type="button"
                          (click)="booking.changeQty(1)"
                          aria-label="Ein Standard-Ticket mehr"
                          [disabled]="d().standingQty >= booking.maxStanding()"
                        >
                          +
                        </button>
                      </span>
                      <button
                        type="button"
                        class="cart-remove"
                        (click)="booking.setStandingQty(0)"
                        aria-label="Alle Standard-Tickets entfernen"
                      >
                        <svg ballIcon="close"></svg>
                      </button>
                    } @else {
                      <span class="cart-count">{{ d().standingQty }} ×</span>
                    }
                  </div>
                  @if (booking.studentTicketActive()) {
                    <div class="cart-row">
                      <span class="cart-label">1 × HTL-Schülerpreis</span
                      ><span class="cart-price">{{
                        money(inventory.prices().standingStudent)
                      }}</span>
                    </div>
                  }
                  @if (booking.regularTickets() > 0) {
                    <div class="cart-row">
                      <span class="cart-label"
                        >{{ booking.regularTickets() }} ×
                        {{ money(inventory.prices().standing) }}</span
                      ><span class="cart-price">{{
                        money(inventory.prices().standing * booking.regularTickets())
                      }}</span>
                    </div>
                  }
                </div>
              }
              @if (d().seats.length > 0) {
                <div class="cart-group">
                  <div class="cart-row cart-head">
                    <span class="cart-label">{{ typeLabel('seated') }}</span><span
                      class="cart-count"
                      >{{ d().seats.length }} ×</span
                    >
                  </div>
                  @for (g of seatGroups(); track g.hall) {
                    <span class="cart-sub">{{ g.hall }}</span>
                    @for (s of g.seats; track $index) {
                      <div class="cart-row">
                        <span class="cart-label">Tisch {{ s.table }} · Platz {{ s.seat }}</span
                        ><span class="cart-price">{{ money(inventory.prices().seated) }}</span>
                        @if (step() === 1) {
                          <button
                            type="button"
                            class="cart-remove"
                            (click)="booking.removeSeat(s)"
                            [attr.aria-label]="inventory.seatLabel(s) + ' entfernen'"
                          >
                            <svg ballIcon="close"></svg>
                          </button>
                        }
                      </div>
                    }
                  }
                </div>
              }
              @if (d().printed) {
                <div class="cart-group">
                  <div class="cart-row">
                    <span class="cart-label">{{ booking.quantity() }} × gedruckte Ballkarte</span
                    ><span class="cart-price">{{ money(booking.printFee()) }}</span>
                  </div>
                </div>
              }
            </div>
            <div class="summary-total">
              <span>Gesamt</span><strong>{{ money(booking.total()) }}</strong>
            </div>
            @switch (step()) {
              @case (1) {
                <button
                  class="button yellow full"
                  (click)="continueToDetails()"
                  [disabled]="!booking.selectionAvailable() || booking.busy() || !config.open()"
                >
                  {{
                    !config.open()
                      ? config.closedLabel()
                      : booking.busy()
                        ? 'Plätze werden reserviert …'
                        : booking.quantity() === 0
                          ? 'Wähle mindestens 1 Ticket'
                          : 'Weiter zu deinen Daten'
                  }}
                </button>
              }
              @case (2) {
                <button class="button yellow full" type="submit" form="contact-form">
                  Buchung überprüfen
                </button>
              }
              @default {
                <button
                  class="button yellow full"
                  (click)="booking.placeOrder()"
                  [disabled]="booking.busy() || d().printed === null || !config.open()"
                >
                  Verbindlich reservieren
                </button>
              }
            }
            <p><svg ballIcon="shield"></svg> Bezahlung per Überweisung, keine Kartendaten nötig.</p>
            <p>Reservierung per E-Mail bestätigen. Danach erhältst du die Rechnung.</p>
          </aside>
        </div>
      </main>
    }
    <ball-footer />
  `,
})
export class BookingPage {
  readonly inventory = inject(InventoryStore);
  readonly booking = inject(BookingStore);
  readonly modal = inject(ModalService);
  readonly config = inject(ConfigStore);
  readonly auth = inject(AuthService);
  readonly user = inject(SessionService).user;

  readonly ready = computed(() => this.inventory.data() !== null);
  readonly d = this.booking.draft;
  readonly step = this.booking.step;
  readonly student = computed(() => this.d().mode === 'student');
  readonly a = availabilityView(this.inventory);
  readonly stepNames = ['Ticket & Platz', 'Deine Daten', 'Überprüfen', 'Bestätigung'];
  readonly money = money;
  readonly typeLabel = typeLabel;
  readonly ticketSummary = ticketSummary;

  constructor() {
    // While seats are being chosen, keep the plan fresh so seats others just reserved show up.
    const poll = setInterval(() => {
      if (this.step() === 1 && !this.booking.busy()) void this.booking.refreshPlan();
    }, 15_000);
    inject(DestroyRef).onDestroy(() => clearInterval(poll));
  }

  scrollToPlan(): void {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById('seat-plan')
      ?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }

  isSelected(table: number, seat: number): boolean {
    const d = this.d();
    return d.seats.some((s) => s.hall === d.hall && s.table === table && s.seat === seat);
  }

  isOccupied(table: number, seat: number): boolean {
    return this.inventory.isOccupied({ hall: this.d().hall, table, seat });
  }

  seatAria(table: number, seat: number): string {
    const state = this.isOccupied(table, seat)
      ? ', belegt'
      : this.isSelected(table, seat)
        ? ', ausgewählt'
        : '';
    return `${this.inventory.halls()[this.d().hall]}, Tisch ${table}, Platz ${seat}${state}`;
  }

  chooseStudent(): void {
    if (!this.booking.chooseStudent()) this.modal.openLogin('checkout');
  }

  /**
   * "Weiter zu deinen Daten": signed-in buyers (guest with name + e-mail, or HTL) continue directly;
   * everyone else first gets the choice guest / HTL login.
   */
  continueToDetails(): void {
    if (this.auth.loggedIn()) void this.booking.next();
    else this.modal.openLogin('checkout');
  }

  /** One short pill above the cart; the prices themselves are in the line items. */
  readonly modeBadge = computed(() => {
    if (this.booking.studentTicketActive()) return 'HTL-Schülerrabatt aktiv';
    return this.d().mode === 'student' ? 'HTL-Account' : 'Gastbestellung';
  });

  /** Chosen seats by hall (hall order), so the hall name shows once above its seats. */
  readonly seatGroups = computed(() => seatGroups(this.d().seats, this.inventory.halls()));

  submitContact(event: SubmitEvent): void {
    event.preventDefault();
    const form = new FormData(event.target as HTMLFormElement);
    const result = this.booking.submitContact(
      String(form.get('name') ?? ''),
      String(form.get('email') ?? ''),
      form.get('consent') === 'on',
    );
    if (result === 'login') this.modal.openLogin('checkout');
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }
}
