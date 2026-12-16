import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { BookingStore } from '../core/booking.store';
import { ConfigStore } from '../core/config.store';
import { money, typeLabel } from '../core/format';
import { HALL_OUTLINES } from '../core/hall-outlines';
import { InventoryStore, seatCount } from '../core/inventory.store';
import { TableLayout } from '../core/models';
import { ModalService } from '../core/modal.service';
import { SessionService } from '../core/session.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { availabilityView } from './availability';
import { AvailabilityOverviewComponent } from './availability-overview.component';
import { FloorPlanComponent, TableView } from './floor-plan.component';

/** Size of the seat popup next to a table (desktop, width also in the styles), to keep it in the window. */
const POPUP_WIDTH = 248;
const POPUP_HEIGHT = 190;

@Component({
  selector: 'ball-booking-page',
  imports: [HeaderComponent, FooterComponent, IconDirective, AvailabilityOverviewComponent, FloorPlanComponent],
  host: {
    style: 'display: contents',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closePopup()',
    '(window:resize)': 'onViewportChange()',
    '(window:scroll)': 'onViewportChange()',
  },
  styles: `
    .seat-popup { position: fixed; z-index: 50; width: 248px; box-sizing: border-box; padding: 16px; background: #fff; border: 1px solid var(--line); border-radius: 6px; box-shadow: 0 10px 30px rgba(60, 20, 30, 0.18); }
    .seat-popup-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
    .seat-popup-head span, .seat-popup p { font-size: 0.8rem; color: var(--muted); }
    .seat-popup p { margin: 4px 0 14px; }
    .seat-popup .quantity { justify-content: space-between; }
    .seat-popup .quantity span { flex: 1; }
    .seat-popup .button { width: 100%; margin-top: 14px; }
    .mobile-bar,
    .mobile-bar-space {
      display: none;
    }
    @media (max-width: 650px) {
      /* The plan box spans the full screen width, so tables get as big as possible. */
      .hall-plan { margin-inline: calc(50% - 50vw); padding-inline: 6px; border-inline: 0; border-radius: 0; }
      /* Hall pills in one row that scrolls sideways. */
      .hall-tabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
      .hall-tabs .pill { flex: 0 0 auto; white-space: nowrap; }
      /* Selection and "Weiter" always in reach while choosing. */
      .mobile-bar { display: flex; position: fixed; z-index: 40; left: 0; right: 0; bottom: 0; align-items: center; justify-content: space-between; gap: 14px; padding: 12px 18px calc(12px + env(safe-area-inset-bottom)); background: #fff; border-top: 1px solid var(--line); box-shadow: 0 -6px 20px rgba(60, 20, 30, 0.08); }
      .mobile-bar div { display: grid; font-size: 0.8rem; color: var(--muted); }
      .mobile-bar strong { font-size: 1rem; color: var(--ink); }
      .mobile-bar .button { flex: 0 0 auto; }
      .mobile-bar-space { display: block; height: 84px; }
      .seat-popup { left: 0 !important; right: 0; top: auto !important; bottom: 0; width: auto; border-radius: 14px 14px 0 0; padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
    }
  `,
  template: `
    <ball-header active="tickets" />
    @if (!ready()) {
      <main id="main" class="container section"><div class="empty">Die Ticketdaten konnten gerade nicht geladen werden.<br><button class="text-link" (click)="inventory.load()">Erneut versuchen</button></div></main>
    } @else {
      <main class="container" id="main">
        <div class="page-head"><span class="eyebrow">Dein Ticket zur Zielgeraden</span><h1>Wir sehen uns <span class="serif">im Palais.</span></h1><p>Such dir deinen Platz aus. Den Rest erledigen wir Schritt für Schritt.</p><ball-availability-overview />@if (config.presaleMessage(); as msg) {<div class="notice presale-notice" role="status"><svg ballIcon="calendar"></svg> {{ msg }}</div>}</div>
        <div class="steps" aria-label="Buchungsfortschritt">
          @for (name of stepNames; track name; let i = $index) {
            <div class="step" [class.active]="step() === i + 1" [class.complete]="step() > i + 1" [attr.aria-current]="step() === i + 1 ? 'step' : null"><span>{{ step() > i + 1 ? '✓' : i + 1 }}</span>{{ name }}</div>
          }
        </div>
        <div class="booking-layout">
          <div class="booking-content">
            @if (step() > 1 && booking.holdUntil() !== null) {
              <div class="notice hold-timer" [class.soon]="booking.holdRemainingMs() <= 60_000" role="timer" aria-live="off"><svg ballIcon="clock"></svg><span>Deine Plätze sind für <strong>{{ booking.holdLabel() }}</strong> Min. reserviert.</span></div>
            }
            @switch (step()) {
              @case (1) {
                <section class="panel">
                  <h2>Wie möchtest du mitfeiern?</h2>
                  <div class="choice-grid">
                    @for (type of types; track type) {
                      <button class="choice" [class.selected]="d().type === type" (click)="booking.setType(type)" [attr.aria-pressed]="d().type === type" [disabled]="a.remaining(type) === 0"><svg [ballIcon]="type === 'seated' ? 'seat' : 'ticket'"></svg><h3>{{ typeLabel(type) }}</h3><p>{{ type === 'seated' ? 'Mit eigenem Platz im Saal deiner Wahl.' : 'Freier Zugang zum Ball und zur Tanzfläche.' }}</p><strong>{{ money(inventory.prices()[type]) }}</strong><span class="ticket-availability" [class.sold-out]="a.remaining(type) === 0">@if (a.remaining(type) === 0) {Ausverkauft} @else {Noch <b>{{ a.count(type) }}</b> {{ a.unitLabel(type, a.remaining(type)) }} verfügbar}</span></button>
                    }
                  </div>
                  <p class="availability-note">Aktuelle Verfügbarkeit. Offene Reservierungen sind bereits abgezogen; deine Auswahl wird erst beim Absenden reserviert.</p>
                  @if (booking.conflict(); as msg) {
                    <div class="notice booking-conflict" role="alert"><svg ballIcon="info"></svg> {{ msg }}</div>
                  }
                  @if (d().type === 'standing') {
                    <div class="quantity-row"><span>Wie viele Tickets brauchst du?</span><div class="quantity"><button (click)="booking.changeQty(-1)" aria-label="Ein Ticket weniger" [disabled]="d().qty === 1">−</button><span aria-live="polite">{{ d().qty }}</span><button (click)="booking.changeQty(1)" aria-label="Ein Ticket mehr" [disabled]="d().qty >= maxStanding()">+</button></div></div>
                    @if (d().qty > a.remaining('standing')) {
                      <p class="error" role="status">Für diese Anzahl sind nicht mehr genügend Standard-Tickets verfügbar. Bitte passe deine Auswahl an.</p>
                    }
                  } @else {
                    <div class="hall-tabs" aria-label="Saal wählen">
                      @for (name of inventory.halls(); track name; let i = $index) {
                        <button class="pill" [class.active]="d().hall === i" (click)="booking.setHall(i)" [attr.aria-pressed]="d().hall === i">{{ name }} <span class="hall-remaining">{{ inventory.remaining('seated', i) }} frei</span></button>
                      }
                    </div>
                    <p class="hall-availability" role="status">{{ inventory.halls()[d().hall] }}: <strong>{{ inventory.remaining('seated', d().hall) }} von {{ inventory.capacity(d().hall) }} Sitzplätzen</strong> noch verfügbar.</p>
                    <div class="hall-plan">
                      <ball-floor-plan [tables]="hallTables()" [outline]="outlines[inventory.halls()[d().hall]]" [table]="tableView" [map]="mobile()" (pickTable)="pickTable($event)" />
                      <div class="seat-legend"><span><i></i>Frei</span><span><i class="selected"></i>Deine Auswahl</span><span><i class="occupied"></i>Belegt</span></div>
                    </div>
                    <p class="note-line"><svg ballIcon="info"></svg> Wähle einen Tisch und die Anzahl der Plätze – bis zu {{ inventory.maxPerOrder() }} pro Buchung, auch an mehreren Tischen. Die Plätze am Tisch werden dir zugeteilt.</p>
                  }
                </section>
              }
              @case (2) {
                <section class="panel">
                  <h2>Schön, dass du dabei bist.</h2>
                  <div class="choice-grid">
                    <button class="choice" [class.selected]="d().mode === 'guest'" (click)="booking.chooseGuest()" [attr.aria-pressed]="d().mode === 'guest'"><svg ballIcon="user"></svg><h3>Als Gast</h3><p>Ohne Account fortfahren.</p></button>
                    <button class="choice" [class.selected]="d().mode === 'student'" (click)="chooseStudent()" [attr.aria-pressed]="d().mode === 'student'"><svg ballIcon="shield"></svg><h3>Als Schüler:in</h3><p>Mit deiner Schul-E-Mail.</p></button>
                  </div>
                  @if (d().mode === 'student' && !user()) {
                    <div class="notice">Bitte melde dich mit deiner Schul-E-Mail an. Wir schicken dir dafür einen Anmeldelink.</div>
                  } @else {
                    <form id="contact-form" (submit)="submitContact($event)">
                      <div class="form-grid">
                        <label class="field"><span>Vor- und Nachname</span><input name="name" autocomplete="name" [value]="d().name" (input)="booking.updateField('name', value($event))" placeholder="Dein vollständiger Name" required maxlength="100"></label>
                        <label class="field"><span>{{ student() ? 'Schul-E-Mail' : 'E-Mail-Adresse' }}</span><input name="email" type="email" autocomplete="email" [value]="d().email" (input)="booking.updateField('email', value($event))" placeholder="du@example.at" required maxlength="180" [attr.readonly]="student() ? '' : null"></label>
                      </div>
                      <label class="check-field"><input name="consent" type="checkbox" required [checked]="d().consent" (change)="booking.updateField('consent', checked($event))"><span>Ich habe die <button type="button" (click)="modal.open({ kind: 'legal', tab: 'privacy' })">Datenschutzhinweise</button> gelesen und bin mit der Verarbeitung meiner Angaben für den Ticketkauf einverstanden.</span></label>
                      <div class="notice"><svg ballIcon="mail"></svg> Du bekommst gleich eine E-Mail mit einem Bestätigungslink. Erst nach deiner Bestätigung ist die Reservierung verbindlich und du erhältst die Rechnung.</div>
                    </form>
                  }
                </section>
                <button class="back-link" (click)="booking.back()">Zurück zur Ticketauswahl</button>
              }
              @default {
                <section class="panel">
                  <h2>Alles auf Start?</h2>
                  <p class="small muted">Bitte überprüfe deine Angaben, bevor du verbindlich reservierst.</p>
                  <dl class="review-list">
                    <dt>Name</dt><dd>{{ d().name }}</dd>
                    <dt>{{ student() ? 'Schul-E-Mail' : 'E-Mail-Adresse' }}</dt><dd>{{ d().email }}</dd>
                    <dt>Zugang</dt><dd>{{ student() ? 'Schülerkonto' : 'Gastbuchung' }}</dd>
                    <dt>Tickets</dt><dd>{{ booking.quantity() }} × {{ typeLabel(d().type) }}</dd>
                    @if (d().tables.length && d().type === 'seated') {
                      <dt>Deine Plätze</dt><dd>@for (t of d().tables; track $index) {@if (!$first) {<br>}{{ inventory.tableSeatsLabel(t) }}}</dd>
                    }
                  </dl>
                  <h3 style="margin:28px 0 6px">Möchtest du zusätzlich gedruckte Ballkarten zum Abholen?</h3>
                  <p class="small muted">Deine digitalen Tickets mit QR-Code bekommst du in jedem Fall per E-Mail.</p>
                  <div class="choice-grid" role="radiogroup" aria-label="Gedruckte Ballkarten">
                    <button class="choice" role="radio" [class.selected]="d().printed === false" [attr.aria-checked]="d().printed === false" (click)="booking.setPrinted(false)"><svg ballIcon="mail"></svg><h3>Nur digital</h3><p>Tickets mit QR-Code per E-Mail.</p><strong>+ {{ money(0) }}</strong></button>
                    <button class="choice" role="radio" [class.selected]="d().printed === true" [attr.aria-checked]="d().printed === true" (click)="booking.setPrinted(true)"><svg ballIcon="ticket"></svg><h3>Digital + gedruckt</h3><p>Zusätzlich gedruckte Ballkarten zum Abholen bei unserem Ticketverkauf.</p><strong>+ {{ money(inventory.printedTicketFee()) }} pro Ticket</strong></button>
                  </div>
                  <div class="notice"><svg ballIcon="calendar"></svg> <strong>Zahlungsfrist für Überweisungen: {{ config.deadlineDays() }} Tage ab Reservierung</strong> – bei einer Reservierung heute also bis {{ config.dueDateIfReservedNow() }}. Nicht rechtzeitig bezahlte Reservierungen werden automatisch storniert.</div>
                  <div class="notice"><svg ballIcon="wallet"></svg> Bezahlen kannst du nach der Bestätigung per Überweisung (IBAN oder GiroCode) oder bar bei unserem Ticketverkauf.</div>
                  <div class="notice"><svg ballIcon="mail"></svg> Nach dem Absenden bekommst du eine E-Mail an <strong>{{ d().email }}</strong>. Bitte bestätige darin deine Reservierung.</div>
                </section>
                <button class="back-link" (click)="booking.back()">Angaben bearbeiten</button>
              }
            }
          </div>
          <aside class="summary" aria-label="Deine Buchungsübersicht">
            <span class="eyebrow">Dein Boxenstopp</span>
            <h2>Dein Abend beginnt hier.</h2>
            <div class="summary-row"><span>{{ booking.quantity() }} × {{ typeLabel(d().type) }}</span><span>{{ money(inventory.prices()[d().type]) }} / Pers.</span></div>
            @if (d().type === 'seated') {
              @for (t of d().tables; track $index) {
                <div class="summary-row"><span>{{ inventory.tableSeatsLabel(t) }}</span></div>
              }
            }
            @if (d().printed) {
              <div class="summary-row"><span>{{ booking.quantity() }} × gedruckte Ballkarte</span><span>{{ money(booking.printFee()) }}</span></div>
            }
            <div class="summary-row"><span>Ticketausgabe</span><span>{{ d().printed === null ? 'Noch offen' : d().printed ? 'Digital + gedruckt' : 'Nur digital' }}</span></div>
            <div class="summary-total"><span>Gesamt</span><strong>{{ money(booking.total()) }}</strong></div>
            @switch (step()) {
              @case (1) {
                <button class="button yellow full" (click)="booking.next()" [disabled]="!booking.selectionAvailable() || booking.busy() || !config.open()">{{ !config.open() ? config.closedLabel() : booking.busy() ? 'Plätze werden reserviert …' : 'Weiter zu deinen Daten' }}</button>
              }
              @case (2) {
                <button class="button yellow full" type="submit" form="contact-form">Buchung überprüfen</button>
              }
              @default {
                <button class="button yellow full" (click)="booking.placeOrder()" [disabled]="booking.busy() || d().printed === null || !config.open()">Verbindlich reservieren</button>
              }
            }
            <p><svg ballIcon="shield"></svg> Bezahlung per Überweisung, keine Kartendaten nötig.</p>
            <p>Reservierung per E-Mail bestätigen. Danach erhältst du die Rechnung.</p>
          </aside>
        </div>
      </main>
      <!-- Outside the step panel: its animation transform would pin position:fixed to the panel. -->
      @if (step() === 1) {
        <div class="mobile-bar-space"></div>
        <div class="mobile-bar">
          <div><span>{{ booking.quantity() }} × {{ typeLabel(d().type) }}</span><strong>{{ money(booking.total()) }}</strong></div>
          <button class="button yellow" (click)="booking.next()" [disabled]="!booking.selectionAvailable() || booking.busy() || !config.open()">{{ !config.open() ? config.closedLabel() : booking.busy() ? 'Wird reserviert …' : 'Weiter' }}</button>
        </div>
      }
      @if (popup(); as p) {
        <div class="seat-popup" role="dialog" [attr.aria-label]="'Plätze an Tisch ' + p.table" [style.left.px]="p.x" [style.top.px]="p.y">
          <div class="seat-popup-head"><strong>Tisch {{ p.table }}</strong><span>{{ inventory.halls()[d().hall] }}</span></div>
          <p>Noch {{ inventory.freeAt(d().hall, p.table) - booking.seatsAt(p.table) }} von {{ tableSize(p.table) }} Plätzen frei</p>
          <div class="quantity"><button (click)="booking.changeTableSeats(p.table, -1)" aria-label="Ein Platz weniger" [disabled]="booking.seatsAt(p.table) === 0">−</button><span aria-live="polite">{{ booking.seatsAt(p.table) }} {{ booking.seatsAt(p.table) === 1 ? 'Platz' : 'Plätze' }}</span><button class="seat-popup-more" (click)="booking.changeTableSeats(p.table, 1)" aria-label="Ein Platz mehr" [disabled]="booking.seatsAt(p.table) >= inventory.freeAt(d().hall, p.table) || booking.quantity() >= inventory.maxPerOrder()">+</button></div>
          <button class="button" (click)="closePopup()">Fertig</button>
        </div>
      }
    }
    <ball-footer />
  `,
})
export class BookingPage {
  readonly inventory = inject(InventoryStore);
  readonly booking = inject(BookingStore);
  readonly modal = inject(ModalService);
  readonly config = inject(ConfigStore);
  readonly user = inject(SessionService).user;

  readonly ready = computed(() => this.inventory.data() !== null);
  readonly d = this.booking.draft;
  readonly step = this.booking.step;
  readonly student = computed(() => this.d().mode === 'student');
  readonly maxStanding = computed(() =>
    Math.min(this.inventory.maxPerOrder(), this.inventory.remaining('standing')),
  );
  readonly a = availabilityView(this.inventory);
  readonly types = ['standing', 'seated'] as const;
  readonly stepNames = ['Ticket & Platz', 'Deine Daten', 'Überprüfen', 'Bestätigung'];
  readonly money = money;
  readonly typeLabel = typeLabel;

  constructor() {
    // While seats are being chosen, keep the plan fresh so seats others just reserved show up.
    const poll = setInterval(() => {
      if (this.step() === 1 && this.d().type === 'seated' && !this.booking.busy()) void this.booking.refreshPlan();
    }, 15_000);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearInterval(poll));
    const phone = window.matchMedia('(max-width: 650px)');
    const onChange = (e: MediaQueryListEvent) => {
      this.mobile.set(e.matches);
      this.closePopup();
    };
    phone.addEventListener('change', onChange);
    destroyRef.onDestroy(() => phone.removeEventListener('change', onChange));
  }

  /** Phones: the plan is a map (drag and pinch) and the popup is a sheet at the bottom. */
  readonly mobile = signal(window.matchMedia('(max-width: 650px)').matches);
  readonly hallTables = computed(() => this.inventory.tables(this.d().hall));
  readonly outlines = HALL_OUTLINES;

  private readonly picked = signal<{ hall: number; table: number; x: number; y: number } | null>(null);
  /** The open seat popup (screen position on desktop), if its table is in the hall shown. */
  readonly popup = computed(() => {
    const p = this.picked();
    return p && p.hall === this.d().hall ? p : null;
  });

  /** Opens the seat popup for the clicked table (a second click on it closes it). */
  pickTable({ table, anchor }: { table: number; anchor: HTMLElement }): void {
    if (this.popup()?.table === table) return this.closePopup();
    const r = anchor.getBoundingClientRect();
    const fitsRight = r.right + 8 + POPUP_WIDTH <= window.innerWidth - 8;
    const x = fitsRight ? r.right + 8 : Math.max(8, r.left - 8 - POPUP_WIDTH);
    const y = Math.max(8, Math.min(r.top, window.innerHeight - POPUP_HEIGHT - 8));
    this.picked.set({ hall: this.d().hall, table, x, y });
    setTimeout(() => document.querySelector<HTMLElement>('.seat-popup-more')?.focus({ preventScroll: true }));
  }

  closePopup(): void {
    this.picked.set(null);
  }

  /** Desktop: clicks outside the popup and outside the tables close it. */
  onDocumentClick(event: MouseEvent): void {
    if (this.popup() && !(event.target as Element).closest?.('.seat-popup, .fp-hit')) this.closePopup();
  }

  /** On desktop the popup is pinned next to its table, so scrolling or resizing closes it. */
  onViewportChange(): void {
    if (this.popup() && !this.mobile()) this.closePopup();
  }

  tableSize(table: number): number {
    const t = this.inventory.tables(this.d().hall).find((x) => x.number === table);
    return t ? seatCount(t) : 0;
  }

  readonly tableView = (t: TableLayout): TableView => {
    const hall = this.d().hall;
    const free = this.inventory.freeAt(hall, t.number);
    const selected = this.booking.seatsAt(t.number);
    const state = selected ? `, ${selected} ausgewählt` : free === 0 ? ', ausgebucht' : '';
    return {
      taken: this.inventory.occupiedAt(hall, t.number),
      selected,
      active: this.popup()?.table === t.number,
      disabled: free === 0 && selected === 0,
      label: `${this.inventory.halls()[hall]}, Tisch ${t.number}: ${free} von ${seatCount(t)} Plätzen frei${state}`,
    };
  };

  chooseStudent(): void {
    if (!this.booking.chooseStudent()) this.modal.openLogin('checkout');
  }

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
