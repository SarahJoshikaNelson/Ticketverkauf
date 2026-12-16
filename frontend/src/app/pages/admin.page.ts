import { Component, computed, inject, input, signal } from '@angular/core';
import { AdminAuthService } from '../core/admin-auth.service';
import { AdminStore, AdminTab, AdminView } from '../core/admin.store';
import { ApiError, NETWORK_ERROR_MESSAGE } from '../core/api.service';
import {
  count,
  dateTime,
  money,
  paymentMethodText,
  ticketCounts,
  typeLabel,
} from '../core/format';
import { InventoryStore } from '../core/inventory.store';
import { ModalService } from '../core/modal.service';
import { Order, OrderStatus } from '../core/models';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { StatusBadgeComponent } from './status-badge.component';

/** Seat state in the admin plan, from the order that holds the seat. */
type SeatState = { order: Order; status: OrderStatus };

@Component({
  selector: 'ball-admin-page',
  imports: [HeaderComponent, FooterComponent, IconDirective, StatusBadgeComponent],
  host: { style: 'display: contents' },
  styles: `
    .seat-btn.free:disabled { background: #fff; border-color: #a47880; color: var(--primary); }
    .seat-btn.s-email { background: #e8edef; border-color: #8a9ca4; color: #3f525a; }
    .seat-btn.s-payment { background: #fff0c1; border-color: #c9a440; color: #6b4f10; }
    .seat-btn.s-paid { background: #2b632c; border-color: #2b632c; color: #fff; }
    .seat-legend i.s-email { background: #e8edef; border-color: #8a9ca4; }
    .seat-legend i.s-payment { background: #fff0c1; border-color: #c9a440; }
    .seat-legend i.s-paid { background: #2b632c; border-color: #2b632c; }
    .count-table td, .count-table th { text-align: right; }
    .count-table td:first-child, .count-table th:first-child { text-align: left; }
    .count-table tr.total td { font-weight: bold; border-bottom: 0; }
    .row-actions { display: flex; gap: 6px; flex-wrap: wrap; }
    .table-action.primary { background: var(--primary); border-color: var(--primary); color: #fff; }
    .view-tabs { margin: 0 0 16px; }
    .ticket-numbers { font-variant-numeric: tabular-nums; }
  `,
  template: `
    <ball-header active="admin" />
    @if (!auth.authenticated()) {
      <main id="main" class="admin-login">
        <form class="admin-login-card" (submit)="login($event)">
          <span class="eyebrow">Ballkomitee</span>
          <h1>Admin-Bereich</h1>
          <p>Bitte gib das Admin-Passwort ein, um Bestellungen und Zahlungen zu verwalten.</p>
          @if (auth.notice(); as notice) {
            <div class="notice" role="status"><svg ballIcon="info"></svg> {{ notice }}</div>
          }
          <label class="field"><span>Passwort</span><input name="password" type="password" autocomplete="current-password" required autofocus maxlength="200" [attr.aria-invalid]="loginError() ? 'true' : null" aria-describedby="admin-login-error"></label>
          <p class="error" id="admin-login-error" role="alert">{{ loginError() }}</p>
          <button class="button full" type="submit" [disabled]="loginBusy()">{{ loginBusy() ? 'Wird geprüft …' : 'Anmelden' }}</button>
          <a href="#home" class="text-link">Zur Ballwebsite</a>
        </form>
      </main>
    } @else {
    <main id="main" class="admin-shell">
      <aside class="admin-side">
        <span class="eyebrow">Ballkomitee</span>
        @for (t of tabs; track t.id) {
          <button class="side-link" [class.active]="admin.tab() === t.id" (click)="admin.tab.set(t.id)"><svg [ballIcon]="t.icon"></svg>{{ t.label }}</button>
        }
        <div class="side-note">FINANZTEAM<br>Zahlungen abgleichen und Eintrittskarten freigeben.<br><br><a href="#home" class="text-link">Zur Ballwebsite</a></div>
      </aside>
      <section class="admin-main">
        <div class="admin-title"><div><h1>{{ admin.tab() === 'orders' ? 'Bestellungen im Blick.' : 'Alles auf einen Blick.' }}</h1><p>Das Cockpit für euer Finanzteam · HTL Leonding Maturaball</p></div><div class="admin-title-actions"><button class="button light compact" (click)="admin.exportCsv()" [disabled]="!ready()"><svg ballIcon="download"></svg> CSV exportieren</button><span class="session-timer" [class.soon]="auth.expiringSoon()" title="Ohne Aktivität wirst du nach 15 Minuten automatisch abgemeldet. Solange du arbeitest, verlängert sich die Sitzung von selbst.">{{ auth.remainingLabel() }}</span><button class="button light compact" (click)="auth.logout()"><svg ballIcon="logout"></svg> Abmelden</button></div></div>
        <div class="hall-tabs admin-mobile-tabs">
          @for (t of tabs; track t.id) {
            <button class="pill" [class.active]="admin.tab() === t.id" (click)="admin.tab.set(t.id)">{{ t.label }}</button>
          }
        </div>
        @if (!ready()) {
          <div class="empty">Die Bestellungen konnten gerade nicht geladen werden.<br><button class="text-link" (click)="reload()">Erneut versuchen</button></div>
        } @else {
          @let c = counts();
          <div class="metrics">
            <article class="metric"><svg ballIcon="ticket"></svg><span class="metric-label">Standard-Tickets verkauft</span><strong>{{ c.standing.paid }}</strong><small>{{ c.standing.payment + c.standing.email }} reserviert · {{ count(c.standing.free) }} von {{ count(c.standing.capacity) }} frei</small></article>
            <article class="metric"><svg ballIcon="seat"></svg><span class="metric-label">Sitzplatz-Tickets verkauft</span><strong>{{ c.seated.paid }}</strong><small>{{ c.seated.payment + c.seated.email }} reserviert · {{ count(c.seated.free) }} von {{ count(c.seated.capacity) }} frei</small></article>
            <article class="metric"><svg ballIcon="clock"></svg><span class="metric-label">Reserviert (offen)</span><strong>{{ c.all.payment + c.all.email }}</strong><small>{{ c.all.payment }} Zahlung offen · {{ c.all.email }} E-Mail unbestätigt</small></article>
            <article class="metric"><svg ballIcon="wallet"></svg><span class="metric-label">Gedruckte Ballkarten</span><strong>{{ c.all.printed }}</strong><small>{{ c.all.printedPaid }} bezahlt · {{ c.all.printed - c.all.printedPaid }} offen (+ {{ money(inventory.printedTicketFee()) }}/Ticket)</small></article>
          </div>
          @switch (admin.tab()) {
            @case ('overview') {
              <section class="chart-card" style="margin-top:22px">
                <div class="card-title"><h2>Tickets im Detail</h2><span>Stornierte Bestellungen sind nicht enthalten</span></div>
                <div class="table-scroll">
                  <table class="count-table">
                    <thead><tr><th>Kategorie</th><th>Verkauft (bezahlt)</th><th>Zahlung offen</th><th>E-Mail unbestätigt</th><th>Noch frei</th><th>Kapazität</th><th>davon gedruckt</th></tr></thead>
                    <tbody>
                      @for (row of countRows(); track row.label) {
                        <tr [class.total]="row.label === 'Gesamt'"><td>{{ row.label }}</td><td>{{ count(row.c.paid) }}</td><td>{{ row.c.payment }}</td><td>{{ row.c.email }}</td><td>{{ count(row.c.free) }}</td><td>{{ count(row.c.capacity) }}</td><td>{{ row.c.printed }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="chart-foot" style="margin-top:14px">Zahlungseingänge gesamt: <strong>{{ money(paidSum()) }}</strong> · offen (E-Mail bestätigt): <strong>{{ money(openSum()) }}</strong></p>
              </section>
              <section class="chart-card" style="margin-top:22px">
                <div class="card-title"><h2>Saalplan</h2><span>Sitzplätze nach Status · Klick öffnet die Bestellung</span></div>
                <div class="hall-tabs" aria-label="Saal wählen" style="margin-top:0">
                  @for (name of inventory.halls(); track name; let i = $index) {
                    <button class="pill" [class.active]="hall() === i" (click)="hall.set(i)" [attr.aria-pressed]="hall() === i">{{ name }} <span class="hall-remaining">{{ hallFree(i) }} frei</span></button>
                  }
                </div>
                <div class="hall-plan">
                  <div class="stage">Tanzfläche / Bühne</div>
                  <div class="tables">
                    @for (table of inventory.tables(); track table) {
                      <div class="table-wrap"><div class="seat-table"><span>Tisch {{ table }}</span>@for (seat of inventory.seatNumbers(); track seat) {
                        @let st = seatState(table, seat);
                        <button class="seat-btn" [class]="st ? 's-' + st.status : 'free'" [disabled]="!st" (click)="st && modal.open({ kind: 'admin-order', id: st.order.id })" [attr.title]="seatTitle(table, seat)" [attr.aria-label]="seatTitle(table, seat)">{{ seat }}</button>
                      }</div></div>
                    }
                  </div>
                  <div class="seat-legend"><span><i></i>Frei</span><span><i class="s-email"></i>Reserviert (E-Mail unbestätigt)</span><span><i class="s-payment"></i>Gebucht, Zahlung offen</span><span><i class="s-paid"></i>Bezahlt</span></div>
                </div>
              </section>
            }
            @default {
              <section class="table-card" style="margin-top:22px">
                <div class="table-toolbar">
                  <h2>Bestellungen</h2>
                  <div class="filters">
                    <input id="admin-search" class="search" aria-label="Bestellungen durchsuchen" placeholder="Name, E-Mail, Bestell- oder Ticket-Nr." [value]="admin.search()" (input)="admin.search.set(value($event))">
                  </div>
                </div>
                <div class="hall-tabs view-tabs" role="tablist" aria-label="Ansicht wählen">
                  @for (v of views; track v.id) {
                    <button class="pill" role="tab" [class.active]="admin.filter() === v.id" [attr.aria-selected]="admin.filter() === v.id" (click)="admin.filter.set(v.id)">{{ v.label }} <span class="hall-remaining">{{ viewCount(v.id) }}</span></button>
                  }
                </div>
                <div class="table-scroll" tabindex="0" role="region" aria-label="Bestellungen – horizontal scrollbar">
                  <table>
                    <thead><tr><th>Bestellung</th><th>Name / E-Mail</th><th>Tickets</th><th>Betrag</th><th>Status</th><th>{{ admin.filter() === 'paid' ? 'Bezahlt am ▼' : 'Bezahlt am' }}</th><th>Aktionen</th></tr></thead>
                    <tbody id="order-rows">
                      @for (o of admin.filtered(); track o.id) {
                        <tr>
                          <td><strong class="mono">{{ o.id }}</strong><small>Bestellt {{ dateTime(o.created) }}</small></td>
                          <td>{{ o.name }}<small>{{ o.email }}</small></td>
                          <td>{{ o.qty }} × {{ typeLabel(o.type) }}<small>{{ o.printed ? 'inkl. ' + o.qty + ' gedruckte Ballkarten (+ ' + money(o.printFee) + ')' : 'Nur digital' }}</small>@if (o.tickets?.length) {<small class="ticket-numbers">{{ ticketNumbers(o) }}</small>}</td>
                          <td>{{ money(o.amount) }}@if (o.printed) {<small>inkl. gedruckter Ballkarten</small>}</td>
                          <td><span ballStatusBadge [status]="o.status"></span>@if (o.status === 'payment') {<small>E-Mail bestätigt</small>}</td>
                          <td>@if (o.paidAt) {{{ dateTime(o.paidAt) }}<small>{{ o.paymentMethod ? paymentMethodText[o.paymentMethod] : '' }}</small>} @else {–}</td>
                          <td><div class="row-actions">
                            @if (o.status === 'payment') {
                              <button class="table-action primary" (click)="modal.open({ kind: 'payment-confirm', id: o.id })">Zahlung bestätigen</button>
                            }
                            @if (o.status !== 'cancelled') {
                              <button class="table-action" (click)="modal.open({ kind: 'cancel-confirm', id: o.id })">Stornieren</button>
                            }
                            <button class="table-action" (click)="modal.open({ kind: 'admin-order', id: o.id })">Details</button>
                          </div></td>
                        </tr>
                      } @empty {
                        <tr><td colspan="7">Keine Bestellungen in dieser Ansicht.</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="table-count" id="table-count">{{ admin.filtered().length }} von {{ admin.orders().length }} Bestellungen · CSV-Export enthält die aktuelle Ansicht</p>
              </section>
            }
          }
        }
      </section>
    </main>
    }
    <ball-footer />
  `,
})
export class AdminPage {
  readonly admin = inject(AdminStore);
  readonly auth = inject(AdminAuthService);
  readonly loginBusy = signal(false);
  readonly loginError = signal('');
  readonly inventory = inject(InventoryStore);
  readonly modal = inject(ModalService);

  /** Route-resolved: whether the order list loaded. */
  readonly loaded = input(false);
  private readonly reloaded = signal(false);
  readonly ready = computed(() => (this.loaded() || this.reloaded()) && this.inventory.data() !== null);
  readonly hall = signal(0);

  readonly tabs: { id: AdminTab; icon: string; label: string }[] = [
    { id: 'overview', icon: 'chart', label: 'Übersicht' },
    { id: 'orders', icon: 'ticket', label: 'Bestellungen' },
  ];
  readonly views: { id: AdminView; label: string }[] = [
    { id: 'all', label: 'Alle Bestellungen' },
    { id: 'paid', label: 'Bezahlte Tickets' },
    { id: 'payment', label: 'Zahlung offen' },
    { id: 'email', label: 'E-Mail unbestätigt' },
  ];

  readonly counts = computed(() => {
    const orders = this.admin.orders();
    const standingCapacity = this.inventory.data()!.standingCapacity;
    const seatedCapacity = this.inventory.seatedCapacity();
    return {
      standing: ticketCounts(orders, 'standing', standingCapacity),
      seated: ticketCounts(orders, 'seated', seatedCapacity),
      all: ticketCounts(orders, null, standingCapacity + seatedCapacity),
    };
  });
  readonly countRows = computed(() => {
    const c = this.counts();
    return [
      { label: 'Standard-Ticket', c: c.standing },
      { label: 'Sitzplatz-Ticket', c: c.seated },
      { label: 'Gesamt', c: c.all },
    ];
  });
  readonly paidSum = computed(() => this.sum('paid'));
  readonly openSum = computed(() => this.sum('payment'));

  /** Seat key `hall-table-seat` → the non-cancelled order holding it. */
  private readonly seatMap = computed(() => {
    const map = new Map<string, SeatState>();
    for (const order of this.admin.orders()) {
      if (order.status === 'cancelled') continue;
      for (const s of order.seats) map.set(`${s.hall}-${s.table}-${s.seat}`, { order, status: order.status });
    }
    return map;
  });

  readonly money = money;
  readonly count = count;
  readonly dateTime = dateTime;
  readonly typeLabel = typeLabel;
  readonly paymentMethodText = paymentMethodText;

  seatState(table: number, seat: number): SeatState | undefined {
    return this.seatMap().get(`${this.hall()}-${table}-${seat}`);
  }

  seatTitle(table: number, seat: number): string {
    const place = `${this.inventory.halls()[this.hall()]}, Tisch ${table}, Platz ${seat}`;
    const st = this.seatState(table, seat);
    if (!st) return `${place}: frei`;
    const what = st.status === 'paid' ? 'bezahlt' : st.status === 'payment' ? 'gebucht, Zahlung offen' : 'reserviert, E-Mail unbestätigt';
    return `${place}: ${what} – ${st.order.name} (${st.order.id})`;
  }

  hallFree(hall: number): number {
    const taken = [...this.seatMap().keys()].filter((k) => k.startsWith(`${hall}-`)).length;
    return this.inventory.seatsPerHall() - taken;
  }

  viewCount(view: AdminView): number {
    return view === 'all' ? this.admin.orders().length : this.admin.orders().filter((o) => o.status === view).length;
  }

  ticketNumbers(o: Order): string {
    const nums = (o.tickets ?? []).map((t) => t.ticketNumber);
    return nums.length > 2 ? `${nums[0]} – ${nums[nums.length - 1]}` : nums.join(', ');
  }

  async login(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.loginBusy()) return;
    const form = event.target as HTMLFormElement;
    const password = String(new FormData(form).get('password') ?? '');
    this.loginBusy.set(true);
    this.loginError.set('');
    try {
      await this.auth.login(password);
      await this.reload();
    } catch (err) {
      const e = ApiError.from(err);
      this.loginError.set(
        e.status === 0 ? NETWORK_ERROR_MESSAGE : e.status === 401 ? 'Falsches Passwort.' : e.message,
      );
      form.reset();
      (form.elements.namedItem('password') as HTMLInputElement | null)?.focus();
    } finally {
      this.loginBusy.set(false);
    }
  }

  async reload(): Promise<void> {
    const [ok] = await Promise.all([this.admin.load(), this.inventory.load()]);
    this.reloaded.set(ok);
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private sum(status: OrderStatus): number {
    return this.admin.orders().filter((o) => o.status === status).reduce((n, o) => n + o.amount, 0);
  }
}
