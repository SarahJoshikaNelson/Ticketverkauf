import { Component, computed, inject, input, signal } from '@angular/core';
import { AdminStore, AdminTab } from '../core/admin.store';
import { countTickets, money, shortDate, statusText, sumAmount, typeLabel } from '../core/format';
import { InventoryStore } from '../core/inventory.store';
import { ModalService } from '../core/modal.service';
import { OrderStatus } from '../core/models';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { StatusBadgeComponent } from './status-badge.component';

@Component({
  selector: 'ball-admin-page',
  imports: [HeaderComponent, FooterComponent, IconDirective, StatusBadgeComponent],
  host: { style: 'display: contents' },
  template: `
    <ball-header active="admin" />
    <main id="main" class="admin-shell">
      <aside class="admin-side">
        <span class="eyebrow">Ballkomitee</span>
        @for (t of tabs; track t.id) {
          <button class="side-link" [class.active]="admin.tab() === t.id" (click)="admin.tab.set(t.id)"><svg [ballIcon]="t.icon"></svg>{{ t.label }}</button>
        }
        <button class="side-link" (click)="modal.openInbox()"><svg ballIcon="mail"></svg>Demo-Postfach</button>
        <div class="side-note">FINANZTEAM · DEMO<br>Dieser Bereich ist frei zugänglich und dient nur zur Vorschau.<br><br><a href="#home" class="text-link">Zur Ballwebsite</a></div>
      </aside>
      <section class="admin-main">
        <div class="admin-title"><div><h1>{{ title() }}</h1><p>Das Cockpit für euer Finanzteam · HTL Leonding Maturaball</p></div><button class="button light compact" (click)="admin.exportCsv()" [disabled]="!ready()"><svg ballIcon="download"></svg> CSV exportieren</button></div>
        <p class="admin-notice"><svg ballIcon="info"></svg> Offene Admin-Demo mit Beispieldaten. Kein geschützter Verwaltungsbereich.</p>
        <div class="hall-tabs admin-mobile-tabs">
          @for (t of tabs; track t.id) {
            <button class="pill" [class.active]="admin.tab() === t.id" (click)="admin.tab.set(t.id)">{{ t.label }}</button>
          }
        </div>
        @if (!ready()) {
          <div class="empty">Die Buchungen konnten gerade nicht geladen werden.<br><button class="text-link" (click)="reload()">Erneut versuchen</button></div>
        } @else {
          @let s = admin.stats();
          <div class="metrics">
            <article class="metric"><svg ballIcon="ticket"></svg><span class="metric-label">Bezahlte Tickets</span><strong>{{ countTickets(s.paid) }}</strong><small>{{ s.paid.length }} bezahlte Buchungen</small></article>
            <article class="metric"><svg ballIcon="wallet"></svg><span class="metric-label">Zahlungseingänge</span><strong>{{ money(sumAmount(s.paid)) }}</strong><small>Nur als bezahlt markierte Beträge</small></article>
            <article class="metric"><svg ballIcon="clock"></svg><span class="metric-label">Offene Zahlungen</span><strong>{{ money(sumAmount(s.open)) }}</strong><small>{{ s.open.length }} bestätigte Reservierungen</small></article>
            <article class="metric"><svg ballIcon="mail"></svg><span class="metric-label">E-Mail unbestätigt</span><strong>{{ s.unverified.length }}</strong><small>{{ countTickets(s.unverified) }} Tickets noch unbestätigt</small></article>
          </div>
          @switch (admin.tab()) {
            @case ('overview') {
              @let c = chart();
              <div class="admin-charts">
                <section class="chart-card">
                  <div class="card-title"><h2>Bestätigte Tickets im Verlauf</h2><span>Letzte {{ c.days.length }} Buchungstage</span></div>
                  <div class="bar-chart" role="img" [attr.aria-label]="c.aria">
                    @for (d of c.days; track d.day) {
                      <div class="bar-col"><span class="bar-value">{{ d.count }}</span><div class="bar" [style.height.px]="d.height"></div><span class="bar-label">{{ shortDate(d.day) }}</span></div>
                    }
                  </div>
                  <p class="chart-foot">Bezahlte Tickets und Reservierungen mit bestätigter E-Mail.</p>
                </section>
                <section class="chart-card">
                  <div class="card-title"><h2>Ticketverteilung</h2><span>Bestätigte Tickets</span></div>
                  <div class="donut-row">
                    <div class="donut" [style.background]="c.donut" role="img" [attr.aria-label]="c.standing + ' Standard-Tickets und ' + c.seated + ' Sitzplatz-Tickets'"><span>{{ c.all }}<small>Tickets gesamt</small></span></div>
                    <div class="chart-legend"><p><i></i>Standard-Ticket <strong>{{ c.standing }}</strong></p><p><i class="yellow"></i>Sitzplatz-Ticket <strong>{{ c.seated }}</strong></p></div>
                  </div>
                  <p class="chart-foot">Sitzplatzbuchungen enthalten die Saal- und Platzzuordnung.</p>
                </section>
              </div>
            }
            @case ('finance') {
              <div class="stat-block">
                <section class="chart-card">
                  <div class="card-title"><h2>Auslastung nach Bereich</h2><span>Beispielkapazitäten</span></div>
                  @for (x of capacity(); track x.name) {
                    <div class="progress-row"><p><span>{{ x.name }}</span><span>{{ x.used }} / {{ x.total }}</span></p><div class="progress-track"><div class="progress-fill" [style.width.%]="x.percent"></div></div></div>
                  }
                  <p class="small muted">Inklusive unbestätigter Demo-Reservierungen. Echte Kapazitäten und Reservierungsfristen müssen festgelegt werden.</p>
                </section>
                <section class="chart-card">
                  <div class="card-title"><h2>Abstimmung fürs Finanzteam</h2></div>
                  <dl class="review-list"><dt>Bereits eingegangene Zahlungen</dt><dd>{{ money(sumAmount(s.paid)) }}</dd><dt>Ausstehend nach E-Mail-Bestätigung</dt><dd>{{ money(sumAmount(s.open)) }}</dd><dt>Potenzial unbestätigter Reservierungen</dt><dd>{{ money(sumAmount(s.unverified)) }} · kein Zahlungseingang</dd><dt>Stornierte Buchungen</dt><dd>{{ cancelledCount() }}</dd></dl>
                  <div class="notice">Zahlungseingänge werden in der Demo manuell markiert. Es gibt keine Bankanbindung. Der CSV-Export berücksichtigt die aktuelle Suche und den Statusfilter.</div>
                  <button class="button light" (click)="admin.exportCsv()"><svg ballIcon="download"></svg> CSV exportieren</button>
                </section>
              </div>
            }
            @default {
              <div style="height:22px"></div>
            }
          }
          <section class="table-card">
            <div class="table-toolbar">
              <h2>Alle Buchungen</h2>
              <div class="filters">
                <input id="admin-search" class="search" aria-label="Buchungen durchsuchen" placeholder="Name, E-Mail oder Buchungsnr." [value]="admin.search()" (input)="admin.search.set(value($event))">
                <select id="admin-filter" class="filter-select" aria-label="Nach Status filtern" (change)="admin.filter.set($any(value($event)))">
                  <option value="all" [selected]="admin.filter() === 'all'">Alle Status</option>
                  @for (st of statuses; track st.value) {
                    <option [value]="st.value" [selected]="admin.filter() === st.value">{{ st.label }}</option>
                  }
                </select>
              </div>
            </div>
            <div class="table-scroll" tabindex="0" role="region" aria-label="Buchungen – horizontal scrollbar">
              <table>
                <thead><tr><th>Buchung</th><th>Name / E-Mail</th><th>Tickets</th><th>Betrag</th><th>Status</th><th>Aktion</th></tr></thead>
                <tbody id="order-rows">
                  @for (o of admin.filtered(); track o.id) {
                    <tr><td><strong>{{ o.id }}</strong><small>{{ o.seed ? 'Beispielbuchung' : 'Deine Demo-Buchung' }}</small></td><td>{{ o.name }}<small>{{ o.email }}</small></td><td>{{ o.qty }} × {{ typeLabel(o.type) }}</td><td>{{ money(o.amount) }}</td><td><span ballStatusBadge [status]="o.status"></span></td><td><button class="table-action" (click)="modal.open({ kind: 'admin-order', id: o.id })">Details</button></td></tr>
                  } @empty {
                    <tr><td colspan="6">Keine Buchungen für diese Suche gefunden.</td></tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="table-count" id="table-count">{{ admin.filtered().length }} von {{ admin.orders().length }} Buchungen · ausschließlich Demo-Daten</p>
          </section>
        }
      </section>
    </main>
    <ball-footer />
  `,
})
export class AdminPage {
  readonly admin = inject(AdminStore);
  readonly inventory = inject(InventoryStore);
  readonly modal = inject(ModalService);

  /** Route-resolved: whether the order list loaded. */
  readonly loaded = input(false);
  private readonly reloaded = signal(false);
  readonly ready = computed(() => (this.loaded() || this.reloaded()) && this.inventory.data() !== null);

  readonly tabs: { id: AdminTab; icon: string; label: string }[] = [
    { id: 'overview', icon: 'chart', label: 'Übersicht' },
    { id: 'orders', icon: 'ticket', label: 'Buchungen' },
    { id: 'finance', icon: 'wallet', label: 'Finanzen & Säle' },
  ];
  readonly statuses = (Object.entries(statusText) as [OrderStatus, string][]).map(([value, label]) => ({ value, label }));
  readonly title = computed(() =>
    this.admin.tab() === 'orders'
      ? 'Buchungen im Blick.'
      : this.admin.tab() === 'finance'
        ? 'Zahlen auf der Zielgeraden.'
        : 'Alles auf einen Blick.',
  );

  /** Confirmed tickets (paid or e-mail verified) per booking day, last 7 days, plus type split. */
  readonly chart = computed(() => {
    const confirmed = this.admin.stats().confirmed;
    const standing = countTickets(confirmed.filter((o) => o.type === 'standing'));
    const seated = countTickets(confirmed.filter((o) => o.type === 'seated'));
    const all = standing + seated;
    const perDay = new Map<string, number>();
    confirmed.forEach((o) => perDay.set(o.created.slice(0, 10), (perDay.get(o.created.slice(0, 10)) ?? 0) + o.qty));
    const keys = [...perDay.keys()].sort().slice(-7);
    const max = Math.max(1, ...keys.map((d) => perDay.get(d)!));
    const share = all ? (standing / all) * 100 : 0;
    return {
      standing,
      seated,
      all,
      days: keys.map((day) => ({ day, count: perDay.get(day)!, height: Math.max(2, (perDay.get(day)! / max) * 135) })),
      aria: keys.map((d) => `${d}: ${perDay.get(d)} Tickets`).join(', '),
      donut: `conic-gradient(var(--primary) 0 ${share}%,var(--yellow) ${share}% 100%)`,
    };
  });

  /** Includes unverified reservations, since they hold seats. */
  readonly capacity = computed(() => {
    const active = this.admin.stats().active;
    const rows = [
      { name: 'Standard-Tickets', used: countTickets(active.filter((o) => o.type === 'standing')), total: this.inventory.data()!.standingCapacity },
      ...this.inventory.halls().map((name, hall) => ({
        name,
        used: active.reduce((n, o) => n + o.seats.filter((x) => x.hall === hall).length, 0),
        total: this.inventory.seatsPerHall(),
      })),
    ];
    return rows.map((r) => ({ ...r, percent: Math.min(100, (r.used / r.total) * 100) }));
  });
  readonly cancelledCount = computed(() => this.admin.orders().filter((o) => o.status === 'cancelled').length);

  readonly money = money;
  readonly sumAmount = sumAmount;
  readonly countTickets = countTickets;
  readonly shortDate = shortDate;
  readonly typeLabel = typeLabel;

  async reload(): Promise<void> {
    const [ok] = await Promise.all([this.admin.load(), this.inventory.load()]);
    this.reloaded.set(ok);
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
