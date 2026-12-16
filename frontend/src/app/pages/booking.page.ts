import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { BookingStore } from '../core/booking.store';
import { ConfigStore } from '../core/config.store';
import { money, typeLabel } from '../core/format';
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

@Component({
  selector: 'ball-booking-page',
  imports: [HeaderComponent, FooterComponent, IconDirective, AvailabilityOverviewComponent, FloorPlanComponent],
  host: { style: 'display: contents' },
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
                      <ball-floor-plan [tables]="inventory.tables(d().hall)" [table]="tableView" (pickTable)="pickTable($event)" />
                      <div class="seat-legend"><span><i></i>Frei</span><span><i class="selected"></i>Deine Auswahl</span><span><i class="occupied"></i>Belegt</span></div>
                    </div>
                    @if (activeTable(); as t) {
                      <div class="quantity-row"><span>{{ inventory.halls()[d().hall] }} · Tisch {{ t }}: Wie viele Plätze?</span><div class="quantity"><button (click)="booking.changeTableSeats(t, -1)" aria-label="Ein Platz weniger" [disabled]="booking.seatsAt(t) === 0">−</button><span aria-live="polite">{{ booking.seatsAt(t) }}</span><button (click)="booking.changeTableSeats(t, 1)" aria-label="Ein Platz mehr" [disabled]="booking.seatsAt(t) >= inventory.freeAt(d().hall, t) || booking.quantity() >= inventory.maxPerOrder()">+</button></div></div>
                    }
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
    inject(DestroyRef).onDestroy(() => clearInterval(poll));
  }

  private readonly picked = signal<{ hall: number; table: number } | null>(null);
  /** Table whose seat counter is shown below the plan, if it is in the hall shown. */
  readonly activeTable = computed(() => {
    const p = this.picked();
    return p && p.hall === this.d().hall ? p.table : null;
  });

  /** Opens the table's counter; a table without seats chosen yet gets its first seat right away. */
  pickTable(table: number): void {
    this.picked.set({ hall: this.d().hall, table });
    if (this.booking.seatsAt(table) === 0) this.booking.changeTableSeats(table, 1);
  }

  readonly tableView = (t: TableLayout): TableView => {
    const hall = this.d().hall;
    const free = this.inventory.freeAt(hall, t.number);
    const selected = this.booking.seatsAt(t.number);
    const state = selected ? `, ${selected} ausgewählt` : free === 0 ? ', ausgebucht' : '';
    return {
      taken: this.inventory.occupiedAt(hall, t.number),
      selected,
      active: this.activeTable() === t.number,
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
