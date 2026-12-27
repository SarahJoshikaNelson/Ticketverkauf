import { Component, computed, inject, input, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import {
  AdminStore,
  AdminTab,
  AdminView,
  SALE_MODE_LABELS,
  VorballView,
} from '../core/admin.store';
import {
  count,
  dateOnly,
  dateTime,
  freeText,
  isFree,
  money,
  paymentMethodText,
  ticketSummary,
} from '../core/format';
import { HALL_OUTLINES } from '../core/hall-outlines';
import { InventoryStore } from '../core/inventory.store';
import { ModalService } from '../core/modal.service';
import {
  Order,
  OrderStatus,
  PresaleInviteResult,
  SaleMode,
  VorballOrderStatus,
} from '../core/models';
import { ToastService } from '../core/toast.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { FloorPlanComponent, SeatView } from './floor-plan.component';
import { StatusBadgeComponent } from './status-badge.component';

/** Seat state in the admin plan, from the order that holds the seat. */
type SeatState = { order: Order; status: OrderStatus };

/**
 * Admin panel in four calm views: Übersicht (money first: paid / outstanding / expected, then
 * tickets per category and what needs doing), Bestellungen (search, status chips, one main action
 * per row), Sitzplätze & Preise (seat plan, prices and quotas) and Werkzeuge (exports, reload).
 * All money totals come from `GET admin/stats`, so the page never adds up prices itself.
 */
@Component({
  selector: 'ball-admin-page',
  imports: [
    HeaderComponent,
    FooterComponent,
    IconDirective,
    StatusBadgeComponent,
    FloorPlanComponent,
  ],
  host: { style: 'display: contents' },
  styles: `
    .seat-legend i.s-email {
      background: #e8edef;
      border-color: #8a9ca4;
    }
    .seat-legend i.s-payment {
      background: #fff0c1;
      border-color: #c9a440;
    }
    .seat-legend i.s-paid {
      background: #2b632c;
      border-color: #2b632c;
    }
  `,
  template: `
    <ball-header active="admin" />
    <main id="main" class="admin-shell">
      <aside class="admin-side">
        <span class="eyebrow">Ballkomitee</span>
        @for (t of tabs; track t.id) {
          <button
            class="side-link"
            [class.active]="admin.tab() === t.id"
            [attr.aria-current]="admin.tab() === t.id ? 'page' : null"
            (click)="admin.tab.set(t.id)"
          >
            <svg [ballIcon]="t.icon"></svg>{{ t.label }}
          </button>
        }
        <div class="side-note">
          <a href="#home" class="text-link">Zur Ballwebsite</a>
        </div>
      </aside>
      <section class="admin-main">
        <div class="admin-title">
          <div>
            <h1>{{ title() }}</h1>
            <p>Das Cockpit für euer Finanzteam · HTL Leonding Maturaball</p>
          </div>
          <div class="admin-title-actions">
            <button class="button light compact" (click)="auth.logout()">
              <svg ballIcon="logout"></svg> Abmelden
            </button>
          </div>
        </div>
        <div class="hall-tabs admin-mobile-tabs">
          @for (t of tabs; track t.id) {
            <button
              class="pill"
              [class.active]="admin.tab() === t.id"
              (click)="admin.tab.set(t.id)"
            >
              {{ t.label }}
            </button>
          }
        </div>
        @if (!ready()) {
          <div class="empty">
            Die Bestellungen konnten gerade nicht geladen werden.<br /><button
              class="text-link"
              (click)="reload()"
            >
              Erneut versuchen
            </button>
          </div>
        } @else {
          @let f = admin.finance()!;
          @switch (admin.tab()) {
            @case ('overview') {
              <div class="metrics finance-kpis">
                <article class="metric kpi kpi-paid">
                  <svg ballIcon="check"></svg>
                  <span class="metric-label">Einnahmen bezahlt</span>
                  <strong>{{ money(f.paidRevenue) }}</strong>
                  <small>{{ orders(f.ordersPaid) }} bezahlt</small>
                  @if (f.committee.orders > 0) {
                    <small class="kpi-committee"
                      >davon {{ tickets(f.committee.tickets) }} Komitee (gratis, 0 €)</small
                    >
                  }
                </article>
                <article class="metric kpi kpi-pending">
                  <svg ballIcon="clock"></svg>
                  <span class="metric-label">Offen / Ausstehend</span>
                  <strong
                    >{{ count(f.ordersAwaitingPayment + f.ordersUnconfirmed)
                    }}<span class="kpi-of">
                      {{
                        f.ordersAwaitingPayment + f.ordersUnconfirmed === 1
                          ? 'Bestellung'
                          : 'Bestellungen'
                      }}</span
                    ></strong
                  >
                  <ul class="kpi-missing">
                    <li>
                      <b>{{ f.ordersAwaitingPayment }}</b> Zahlung fehlt
                      <span>({{ tickets(awaitingTickets()) }})</span>
                    </li>
                    <li>
                      <b>{{ f.ordersUnconfirmed }}</b> E-Mail-Bestätigung fehlt
                      <span>({{ tickets(unconfirmedTickets()) }})</span>
                    </li>
                  </ul>
                </article>
                <article class="metric kpi">
                  <svg ballIcon="chart"></svg>
                  <span class="metric-label">Verkaufte Tickets</span>
                  <strong
                    >{{ count(soldTickets())
                    }}<span class="kpi-of"> / {{ count(capacity()) }}</span></strong
                  >
                  <small
                    >bezahlt · {{ count(bookedTickets()) }} reserviert ·
                    {{ count(freeTickets()) }} frei</small
                  >
                </article>
                <article class="metric kpi kpi-printed">
                  <svg ballIcon="ticket"></svg>
                  <span class="metric-label">Gedruckte Tickets</span>
                  <strong>{{ count(f.printed.tickets) }}</strong>
                  <small
                    >{{ count(f.printed.paidTickets) }} bezahlt ·
                    {{ count(f.printed.tickets - f.printed.paidTickets) }} offen · zum
                    Abholen</small
                  >
                </article>
              </div>

              <section class="admin-alerts" aria-label="Zu erledigen">
                @if (admissionTickets() > f.plannedTickets) {
                  <p class="admin-alert over-plan" role="alert">
                    <svg ballIcon="info"></svg>
                    <span
                      ><strong>Achtung: {{ tickets(admissionTickets()) }} verkauft</strong> –
                      geplant waren höchstens {{ count(f.plannedTickets) }}. Absolutes Maximum:
                      {{ count(admissionCapacity()) }}.</span
                    >
                  </p>
                }
                @if (f.ordersAwaitingPayment > 0) {
                  <button class="admin-alert" (click)="admin.showOrders('payment')">
                    <svg ballIcon="clock"></svg>
                    <span
                      ><strong>{{ orders(f.ordersAwaitingPayment) }}</strong> ({{
                        tickets(awaitingTickets())
                      }}) – Zahlung fehlt noch</span
                    >
                    <span class="admin-alert-go">Ansehen</span>
                  </button>
                }
                @if (f.ordersUnconfirmed > 0) {
                  <button class="admin-alert quiet" (click)="admin.showOrders('email')">
                    <svg ballIcon="mail"></svg>
                    <span
                      ><strong>{{ orders(f.ordersUnconfirmed) }}</strong> ({{
                        tickets(unconfirmedTickets())
                      }}) – E-Mail-Bestätigung fehlt noch</span
                    >
                    <span class="admin-alert-go">Ansehen</span>
                  </button>
                }
                @if (f.ordersAwaitingPayment === 0 && f.ordersUnconfirmed === 0) {
                  <p class="admin-alert done">
                    <svg ballIcon="check"></svg> Alles erledigt – nichts ist offen.
                  </p>
                }
              </section>

              <section class="chart-card admin-card">
                <div class="card-title">
                  <h2>Tickets nach Kategorie</h2>
                  <span>Stornierte Bestellungen sind nicht enthalten</span>
                </div>
                <div class="table-scroll">
                  <table class="admin-table revenue-table">
                    <thead>
                      <tr>
                        <th>Kategorie</th>
                        <th class="num">Bezahlt</th>
                        <th class="num">Offen</th>
                        <th class="num">Frei / Kontingent</th>
                        <th class="num">Einnahmen bezahlt</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (c of f.categories; track c.type) {
                        <tr>
                          <td>
                            {{ c.type === 'seated' ? 'Sitzplatz (Aufpreis)' : c.name
                            }}<small>{{
                              c.type === 'seated'
                                ? 'ab ' + money(c.unitPrice) + ' pro Platz'
                                : money(c.unitPrice) + ' pro Ticket'
                            }}</small>
                          </td>
                          <td class="num">{{ count(c.paid) }}</td>
                          <td class="num">{{ count(c.awaitingPayment + c.unconfirmed) }}</td>
                          <td class="num">{{ count(c.free) }} / {{ count(c.capacity) }}</td>
                          <td class="num">{{ money(c.paidRevenue) }}</td>
                        </tr>
                      }
                      <tr class="total">
                        <td>Gesamt</td>
                        <td class="num">{{ count(soldTickets()) }}</td>
                        <td class="num">{{ count(bookedTickets()) }}</td>
                        <td class="num">{{ count(freeTickets()) }} / {{ count(capacity()) }}</td>
                        <td class="num">{{ money(f.paidRevenue) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            }
            @case ('orders') {
              <section class="table-card admin-card">
                <div class="table-toolbar">
                  <input
                    id="admin-search"
                    class="search"
                    type="search"
                    aria-label="Bestellungen durchsuchen"
                    placeholder="Suchen: Name, E-Mail, Referenz oder Ticket-Nr."
                    [value]="admin.search()"
                    (input)="admin.search.set(value($event))"
                  />
                  <button
                    class="button light compact"
                    (click)="admin.exportCsv()"
                    [disabled]="!admin.filtered().length"
                  >
                    <svg ballIcon="download"></svg> CSV dieser Ansicht
                  </button>
                </div>
                <div class="hall-tabs view-tabs" role="tablist" aria-label="Status filtern">
                  @for (v of views; track v.id) {
                    <button
                      class="pill"
                      role="tab"
                      [class.active]="admin.filter() === v.id"
                      [attr.aria-selected]="admin.filter() === v.id"
                      (click)="admin.filter.set(v.id)"
                    >
                      {{ v.label }} <span class="hall-remaining">{{ viewCount(v.id) }}</span>
                    </button>
                  }
                </div>
                <div
                  class="table-scroll"
                  tabindex="0"
                  role="region"
                  aria-label="Bestellungen – horizontal scrollbar"
                >
                  <table class="admin-table orders-table">
                    <thead>
                      <tr>
                        <th>Bestellung</th>
                        <th>Tickets</th>
                        <th>Gekauft</th>
                        <th class="num">Betrag</th>
                        <th>Status · was fehlt</th>
                        <th class="actions-col"><span class="sr-only">Aktionen</span></th>
                      </tr>
                    </thead>
                    <tbody id="order-rows">
                      @for (o of admin.filtered(); track o.id) {
                        <tr [class.cancelled]="o.status === 'cancelled'">
                          <td>
                            <strong>{{ o.name }}</strong>
                            <small>{{ o.email }}</small>
                            <small class="order-ref mono"
                              >{{ o.id }}{{ o.payment ? ' · ' + o.payment.reference : '' }}</small
                            >
                          </td>
                          <td>
                            <div class="qty-chips">
                              @if (o.standingQty) {
                                <span class="qty-chip">{{ o.standingQty }} × Standard</span>
                              }
                              @if (o.seatedQty) {
                                <span class="qty-chip seat">{{ o.seatedQty }} × Sitzplatz</span>
                              }
                              @if (o.printed) {
                                <span class="qty-chip printed">Gedruckt</span>
                              } @else {
                                <span class="qty-chip digital">Nur digital</span>
                              }
                            </div>
                            @if (o.seats.length) {
                              <small>{{ seatList(o) }}</small>
                            }
                            @if (o.tickets?.length) {
                              <small class="ticket-numbers mono"
                                >Ticket-Nr. {{ ticketNumbers(o) }}</small
                              >
                            }
                          </td>
                          <td class="order-dates">
                            {{ dateOnly(o.created) }}
                            <small>{{ time(o.created) }} Uhr</small>
                            @if (o.paidAt) {
                              <small class="paid-on"
                                >{{ isFree(o) ? 'Gratis seit' : 'Bezahlt' }}
                                {{ dateOnly(o.paidAt) }}</small
                              >
                            }
                          </td>
                          <td class="num amount">
                            @if (isFree(o)) {
                              {{ money(0) }}
                              <small class="free-note">gratis – nicht bezahlt</small>
                            } @else {
                              {{ money(o.amount) }}
                            }
                          </td>
                          <td>
                            <span
                              ballStatusBadge
                              [status]="o.status"
                              [method]="o.paymentMethod"
                            ></span>
                            <small class="missing" [class.warn]="o.status === 'payment'">{{
                              missing(o)
                            }}</small>
                          </td>
                          <td class="actions-col">
                            <div class="row-actions">
                              @if (o.status === 'payment') {
                                <button
                                  class="table-action primary"
                                  (click)="modal.open({ kind: 'payment-confirm', id: o.id })"
                                >
                                  Als bezahlt markieren
                                </button>
                              }
                              <button
                                class="table-action"
                                (click)="modal.open({ kind: 'admin-order', id: o.id })"
                                [attr.aria-label]="'Details zu ' + o.id"
                              >
                                Details
                              </button>
                            </div>
                          </td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="6" class="empty-row">
                            {{
                              admin.search()
                                ? 'Keine Bestellung passt zu „' + admin.search() + '“.'
                                : 'Keine Bestellungen in dieser Ansicht.'
                            }}
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="table-count" id="table-count">
                  {{ admin.filtered().length }} von {{ admin.orders().length }} Bestellungen ·
                  Stornieren und Zahlart im Detail-Dialog
                </p>
              </section>
            }
            @case ('seats') {
              <section class="chart-card admin-card">
                <div class="card-title">
                  <h2>Saalplan</h2>
                  <span>Sitzplätze nach Status · Klick öffnet die Bestellung</span>
                </div>
                <div class="hall-tabs" aria-label="Saal wählen" style="margin-top:0">
                  @for (name of inventory.halls(); track name; let i = $index) {
                    <button
                      class="pill"
                      [class.active]="hall() === i"
                      (click)="hall.set(i)"
                      [attr.aria-pressed]="hall() === i"
                    >
                      {{ name }} <span class="hall-remaining">{{ hallFree(i) }} frei</span>
                    </button>
                  }
                </div>
                <div class="hall-plan">
                  <ball-floor-plan
                    [tables]="inventory.tables(hall())"
                    [outline]="outlines[inventory.halls()[hall()]]"
                    [seat]="seatView"
                    (pick)="openSeat($event.table, $event.seat)"
                  />
                  <div class="seat-legend">
                    <span><i></i>Frei</span><span><i class="s-email"></i>E-Mail unbestätigt</span
                    ><span><i class="s-payment"></i>Zahlung offen</span
                    ><span><i class="s-paid"></i>Bezahlt</span>
                  </div>
                </div>
              </section>
              <section class="chart-card admin-card">
                <div class="card-title">
                  <h2>Preise &amp; Kontingente</h2>
                  <span>Nur lesbar · festgelegt in der Server-Konfiguration</span>
                </div>
                <div class="table-scroll">
                  <table class="admin-table">
                    <thead>
                      <tr>
                        <th>Kategorie</th>
                        <th class="num">Preis</th>
                        <th class="num">Kontingent</th>
                        <th class="num">Vergeben</th>
                        <th class="num">Frei</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (c of f.categories; track c.type) {
                        <tr>
                          <td>
                            {{ c.type === 'seated' ? 'Sitzplatz (Aufpreis zum Ticket)' : c.name }}
                            @if (c.type === 'standing') {
                              <small
                                >HTL-Schüler:innen: 1 Ticket um
                                {{ money(inventory.prices().standingStudent) }} · Abendkassa
                                {{ money(inventory.prices().evening) }}</small
                              >
                            } @else {
                              <small>
                                @for (h of inventory.halls(); track h; let i = $index) {
                                  @if (inventory.prices().seats[i] != null) {
                                    <span class="hall-price"
                                      >{{ h }} {{ money(inventory.seatPrice(i)) }}</span
                                    >
                                  }
                                }
                              </small>
                            }
                          </td>
                          <td class="num">
                            {{ c.type === 'seated' ? 'ab ' : '' }}{{ money(c.unitPrice) }}
                          </td>
                          <td class="num">{{ count(c.capacity) }}</td>
                          <td class="num">
                            {{ count(c.paid + c.awaitingPayment + c.unconfirmed) }}
                          </td>
                          <td class="num">{{ count(c.free) }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="chart-foot admin-foot">
                  Preise ändern: <code>PRICE_STANDARD</code>, <code>PRICE_STUDENT</code>,
                  <code>PRICE_EVENING</code>, <code>PRICE_PRINTED</code> und
                  <code>PRICE_SEAT_*</code> (pro Saal) in der Server-Konfiguration setzen und das
                  Backend neu starten. Bestehende Bestellungen behalten ihren Preis.
                </p>
              </section>
            }
            @case ('vorball') {
              <p class="admin-notice vorball-admin-notice">
                <svg ballIcon="info"></svg> Vorball am {{ vorballDay }} im Empire – eigenes
                Kontingent, eigene Umsätze. Physische Karten, Ausgabe an der HTL Leonding.
              </p>
              @if (admin.vorballStats(); as v) {
                <div class="metrics finance-kpis vorball-kpis">
                  <article class="metric kpi kpi-paid">
                    <svg ballIcon="check"></svg>
                    <span class="metric-label">Bezahlt</span>
                    <strong>{{ money(v.paidRevenue) }}</strong>
                    <small
                      >{{ orders(v.ordersPaid) }}
                      @if (v.freeCards > 0) {
                        · {{ count(v.freeCards) }} gratis (Maturant:innen)
                      }
                    </small>
                  </article>
                  <article class="metric kpi kpi-pending">
                    <svg ballIcon="clock"></svg>
                    <span class="metric-label">Zahlung offen</span>
                    <strong>{{ money(v.pendingRevenue) }}</strong>
                    <small>{{ orders(v.ordersAwaitingPayment) }}</small>
                  </article>
                  <article class="metric kpi">
                    <svg ballIcon="ticket"></svg>
                    <span class="metric-label">Restkarten</span>
                    <ul class="kpi-missing vorball-stock">
                      @for (c of v.categories; track c.type) {
                        <li>
                          <b>{{ count(c.remaining) }}</b> / {{ count(c.capacity) }}
                          {{ c.type === 'event' ? 'Vorball' : 'Saison' }}
                        </li>
                      }
                    </ul>
                  </article>
                  <article class="metric kpi">
                    <svg ballIcon="user"></svg>
                    <span class="metric-label">Abgeholt</span>
                    <strong
                      >{{ count(v.cardsPickedUp)
                      }}<span class="kpi-of">
                        {{ v.cardsPickedUp === 1 ? 'Karte' : 'Karten' }}</span
                      ></strong
                    >
                    <small>{{ count(v.cardsToHandOut) }} bezahlt, noch auszugeben</small>
                  </article>
                </div>
              } @else {
                <div class="empty">
                  Die Vorball-Daten konnten gerade nicht geladen werden.<br /><button
                    class="text-link"
                    (click)="admin.loadVorball()"
                  >
                    Erneut versuchen
                  </button>
                </div>
              }
              <section class="chart-card admin-card vorball-gratis">
                <div class="card-title"><h2>Gratis-Links für Maturant:innen</h2></div>
                <form class="presale-invite" (submit)="sendVorballInvites($event)">
                  <label class="field">
                    <span>E-Mail-Adressen der Maturant:innen (eine pro Zeile)</span>
                    <textarea
                      name="emails"
                      rows="6"
                      required
                      spellcheck="false"
                      placeholder="vorname.nachname@students.htl-leonding.ac.at"
                    ></textarea>
                    <small
                      >Jede Adresse bekommt einen persönlichen Link für genau 1 Vorball-Karte,
                      gratis. Wer schon einen unbenutzten Link hat, bekommt denselben noch
                      einmal.</small
                    >
                  </label>
                  <button class="button compact" type="submit" [disabled]="admin.vorballBusy()">
                    <svg ballIcon="mail"></svg>
                    {{ admin.vorballBusy() ? 'Wird gesendet …' : 'Gratis-Links senden' }}
                  </button>
                </form>
                @if (admin.vorballInviteResults(); as results) {
                  <p class="tool-text presale-invite-result" role="status">
                    {{ vorballInviteSent() }} von {{ results.length }}
                    {{ results.length === 1 ? 'Adresse' : 'Adressen' }} verschickt.
                  </p>
                  @if (vorballInviteProblems().length) {
                    <ul class="presale-invite-problems">
                      @for (r of vorballInviteProblems(); track r.email) {
                        <li>
                          <strong>{{ r.email }}</strong> – {{ inviteProblem(r) }}
                        </li>
                      }
                    </ul>
                  }
                }
              </section>
              <section class="table-card admin-card vorball-orders">
                <div class="table-toolbar">
                  <h2>Vorball-Bestellungen</h2>
                  <input
                    class="search"
                    type="search"
                    placeholder="Name, E-Mail oder VORBALL-…"
                    aria-label="Vorball-Bestellungen durchsuchen"
                    [value]="admin.vorballSearch()"
                    (input)="admin.vorballSearch.set(inputValue($event))"
                  />
                </div>
                <div class="hall-tabs view-tabs" role="tablist" aria-label="Status filtern">
                  @for (vw of vorballViews; track vw.id) {
                    <button
                      class="pill"
                      role="tab"
                      [class.active]="admin.vorballFilter() === vw.id"
                      [attr.aria-selected]="admin.vorballFilter() === vw.id"
                      (click)="admin.vorballFilter.set(vw.id)"
                    >
                      {{ vw.label }}
                    </button>
                  }
                </div>
                @if (admin.vorballFiltered().length) {
                  <div class="table-scroll">
                    <table class="admin-table vorball-table">
                      <thead>
                        <tr>
                          <th>Bestellung</th>
                          <th>Karten</th>
                          <th class="num">Betrag</th>
                          <th>Status</th>
                          <th>Abgeholt</th>
                          <th>Aktion</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (o of admin.vorballFiltered(); track o.id) {
                          <tr [class.cancelled]="o.status === 'cancelled'">
                            <td>
                              <strong>{{ o.firstName }} {{ o.lastName }}</strong>
                              <small>{{ o.email }}</small>
                              <small class="mono">{{ o.id }}</small>
                            </td>
                            <td>
                              <span class="qty-chips">
                                @if (o.quantityEvent > 0) {
                                  <span class="qty-chip">{{ o.quantityEvent }} × Vorball</span>
                                }
                                @if (o.quantitySeason > 0) {
                                  <span class="qty-chip seat">{{ o.quantitySeason }} × Saison</span>
                                }
                              </span>
                              <small>{{ dateTime(o.createdAt) }}</small>
                            </td>
                            <td class="num">
                              {{ money(o.totalAmount) }}
                              @if (isFree(o)) {
                                <small class="free-note">gratis – nicht bezahlt</small>
                              }
                            </td>
                            <td>
                              <span
                                class="badge"
                                [class.payment]="o.status === 'awaiting_payment'"
                                [class.paid]="o.status === 'paid'"
                                [class.free]="isFree(o)"
                                [class.cancelled]="o.status === 'cancelled'"
                                >{{
                                  isFree(o) ? freeText(o.paymentMethod) : vorballStatus(o.status)
                                }}</span
                              >
                              @if (o.paymentDueAt) {
                                <small>fällig bis {{ dateOnly(o.paymentDueAt) }}</small>
                              } @else if (o.paidAt) {
                                <small
                                  >{{ o.paymentMethod === 'free' ? 'gratis' : 'bezahlt' }}
                                  {{ dateOnly(o.paidAt)
                                  }}{{ o.paymentMethod === 'cash' ? ' · bar' : '' }}</small
                                >
                              }
                            </td>
                            <td>
                              <label class="vorball-pickup">
                                <input
                                  type="checkbox"
                                  [checked]="o.pickedUp"
                                  [disabled]="o.status !== 'paid' || admin.vorballBusy()"
                                  (change)="admin.vorballPickup(o.id, checkedValue($event))"
                                  [attr.aria-label]="
                                    'Karten von ' + o.firstName + ' ' + o.lastName + ' abgeholt'
                                  "
                                />
                                {{ o.pickedUp ? 'Abgeholt' : o.status === 'paid' ? 'Offen' : '–' }}
                              </label>
                              @if (o.pickedUpAt) {
                                <small>{{ dateTime(o.pickedUpAt) }}</small>
                              }
                            </td>
                            <td class="vorball-actions">
                              @if (o.status === 'awaiting_payment') {
                                <button
                                  class="table-action primary"
                                  [disabled]="admin.vorballBusy()"
                                  (click)="admin.vorballMarkPaid(o.id, 'transfer')"
                                >
                                  Als bezahlt markieren
                                </button>
                                <button
                                  class="table-action"
                                  [disabled]="admin.vorballBusy()"
                                  (click)="admin.vorballMarkPaid(o.id, 'cash')"
                                  title="Bar an der HTL bezahlt"
                                >
                                  Bar
                                </button>
                              }
                              @if (o.status !== 'cancelled' && !o.pickedUp) {
                                <button
                                  class="table-action"
                                  [disabled]="admin.vorballBusy()"
                                  (click)="cancelVorball(o.id)"
                                >
                                  Stornieren
                                </button>
                              }
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                } @else {
                  <div class="empty">Keine Vorball-Bestellungen für diese Auswahl.</div>
                }
                <p class="table-count">
                  {{ admin.vorballFiltered().length }} von {{ admin.vorballOrders().length }}
                  Vorball-Bestellungen
                </p>
              </section>
              <section class="table-card admin-card presale-tokens vorball-invites">
                <div class="table-toolbar">
                  <h2>Gratis-Links</h2>
                  <span class="small muted"
                    >{{ admin.vorballInvites().length }} verschickt ·
                    {{ admin.usedVorballInvites() }} benutzt</span
                  >
                </div>
                @if (admin.vorballInvites().length) {
                  <div class="table-scroll">
                    <table class="admin-table">
                      <thead>
                        <tr>
                          <th>E-Mail</th>
                          <th>Status</th>
                          <th>Erstellt</th>
                          <th>Benutzt</th>
                          <th>Link</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (t of admin.vorballInvites(); track t.id) {
                          <tr>
                            <td>{{ t.email }}</td>
                            <td>
                              <span
                                class="badge"
                                [class.paid]="t.status === 'used'"
                                [class.email]="t.status === 'unused'"
                                >{{ t.status === 'used' ? 'Benutzt' : 'Offen' }}</span
                              >
                            </td>
                            <td>{{ dateTime(t.createdAt) }}</td>
                            <td>
                              @if (t.usedAt) {
                                {{ dateTime(t.usedAt) }}
                                @if (t.orderId) {
                                  <small class="mono">{{ t.orderId }}</small>
                                }
                              } @else {
                                –
                              }
                            </td>
                            <td>
                              <button
                                type="button"
                                class="copy-btn"
                                [class.done]="copiedToken() === -t.id"
                                (click)="copyLink(-t.id, t.link)"
                                [attr.aria-label]="'Gratis-Link für ' + t.email + ' kopieren'"
                              >
                                {{ copiedToken() === -t.id ? 'Kopiert ✓' : 'Kopieren' }}
                              </button>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                } @else {
                  <div class="empty">Noch keine Gratis-Links verschickt.</div>
                }
              </section>
            }
            @case ('presale') {
              <div class="tools-grid presale-grid">
                <section class="chart-card admin-card">
                  <div class="card-title">
                    <h2>Verkaufsmodus</h2>
                    @if (admin.saleMode(); as m) {
                      <span>Aktuell: {{ saleModeLabels[m] }}</span>
                    }
                  </div>
                  <div class="hall-tabs view-tabs" role="radiogroup" aria-label="Verkaufsmodus">
                    @for (m of saleModes; track m.id) {
                      <button
                        class="pill"
                        role="radio"
                        [class.active]="admin.saleMode() === m.id"
                        [attr.aria-checked]="admin.saleMode() === m.id"
                        [disabled]="admin.presaleBusy() || !admin.presaleLoaded()"
                        (click)="admin.setSaleMode(m.id)"
                      >
                        {{ m.label }}
                      </button>
                    }
                  </div>
                  <p class="tool-text">{{ modeHint() }}</p>
                </section>
                <section class="chart-card admin-card">
                  <div class="card-title"><h2>Presale-Links senden</h2></div>
                  <form class="presale-invite" (submit)="sendInvites($event)">
                    <label class="field">
                      <span>E-Mail-Adressen der Maturant:innen (eine pro Zeile)</span>
                      <textarea
                        name="emails"
                        rows="6"
                        required
                        spellcheck="false"
                        placeholder="vorname.nachname@students.htl-leonding.ac.at"
                      ></textarea>
                      <small
                        >Jede Adresse bekommt einen persönlichen Link für eine Bestellung. Wer schon
                        einen unbenutzten Link hat, bekommt denselben noch einmal.</small
                      >
                    </label>
                    <button class="button compact" type="submit" [disabled]="admin.presaleBusy()">
                      <svg ballIcon="mail"></svg>
                      {{ admin.presaleBusy() ? 'Wird gesendet …' : 'Presale-Links senden' }}
                    </button>
                  </form>
                  @if (admin.inviteResults(); as results) {
                    <p class="tool-text presale-invite-result" role="status">
                      {{ inviteSent() }} von {{ results.length }}
                      {{ results.length === 1 ? 'Adresse' : 'Adressen' }} verschickt.
                    </p>
                    @if (inviteProblems().length) {
                      <ul class="presale-invite-problems">
                        @for (r of inviteProblems(); track r.email) {
                          <li>
                            <strong>{{ r.email }}</strong> – {{ inviteProblem(r) }}
                          </li>
                        }
                      </ul>
                    }
                  }
                </section>
              </div>
              <section class="table-card admin-card presale-tokens">
                <div class="table-toolbar">
                  <h2>Presale-Links</h2>
                  <span class="small muted"
                    >{{ admin.presaleTokens().length }} verschickt ·
                    {{ admin.usedTokens() }} benutzt</span
                  >
                </div>
                @if (admin.presaleTokens().length) {
                  <div class="table-scroll">
                    <table class="admin-table">
                      <thead>
                        <tr>
                          <th>E-Mail</th>
                          <th>Status</th>
                          <th>Erstellt</th>
                          <th>Benutzt</th>
                          <th>Link</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (t of admin.presaleTokens(); track t.id) {
                          <tr>
                            <td>{{ t.email }}</td>
                            <td>
                              <span
                                class="badge"
                                [class.paid]="t.status === 'used'"
                                [class.email]="t.status === 'unused'"
                                >{{ t.status === 'used' ? 'Benutzt' : 'Offen' }}</span
                              >
                            </td>
                            <td>{{ dateTime(t.createdAt) }}</td>
                            <td>
                              @if (t.usedAt) {
                                {{ dateTime(t.usedAt) }}
                                @if (t.orderId) {
                                  <small class="mono">{{ t.orderId }}</small>
                                }
                              } @else {
                                –
                              }
                            </td>
                            <td>
                              <button
                                type="button"
                                class="copy-btn"
                                [class.done]="copiedToken() === t.id"
                                (click)="copyLink(t.id, t.link)"
                                [attr.aria-label]="'Presale-Link für ' + t.email + ' kopieren'"
                              >
                                {{ copiedToken() === t.id ? 'Kopiert ✓' : 'Kopieren' }}
                              </button>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                } @else {
                  <div class="empty">Noch keine Presale-Links verschickt.</div>
                }
              </section>
            }
            @default {
              <div class="tools-grid">
                <section class="chart-card admin-card">
                  <div class="card-title"><h2>Export</h2></div>
                  <p class="tool-text">
                    Alle Bestellungen mit Tickets, Plätzen, Beträgen und Ticket-Nummern als CSV
                    (Excel-tauglich, Semikolon-getrennt).
                  </p>
                  <button class="button light compact" (click)="exportAll()">
                    <svg ballIcon="download"></svg> Alle Bestellungen als CSV
                  </button>
                </section>
                <section class="chart-card admin-card">
                  <div class="card-title">
                    <h2>Gedruckte Tickets</h2>
                    <span>1 Ticket pro Seite</span>
                  </div>
                  <p class="tool-text">
                    Alle gedruckten Ballkarten bezahlter, nicht stornierter Bestellungen als ein PDF
                    (A6 quer, mit Name, Bestellung, Ticket-Nummer und QR-Code) – fertig zum Drucken
                    und Schneiden.
                  </p>
                  <button
                    class="button light compact"
                    (click)="admin.downloadPrintedTickets()"
                    [disabled]="admin.pdfBusy()"
                    [attr.aria-busy]="admin.pdfBusy()"
                  >
                    <svg ballIcon="download"></svg>
                    {{
                      admin.pdfBusy()
                        ? 'PDF wird erstellt …'
                        : 'Gedruckte Tickets als PDF herunterladen'
                    }}
                  </button>
                </section>
              </div>
            }
          }
        }
      </section>
    </main>
    <ball-footer />
  `,
})
export class AdminPage {
  readonly admin = inject(AdminStore);
  readonly auth = inject(AuthService);
  readonly inventory = inject(InventoryStore);
  readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  readonly vorballDay = '27.02.';
  readonly vorballViews: { id: VorballView; label: string }[] = [
    { id: 'all', label: 'Alle' },
    { id: 'awaiting_payment', label: 'Zahlung offen' },
    { id: 'paid', label: 'Bezahlt' },
    { id: 'pickup', label: 'Abholung offen' },
    { id: 'cancelled', label: 'Storniert' },
  ];

  vorballStatus(status: VorballOrderStatus): string {
    return { awaiting_payment: 'Zahlung offen', paid: 'Bezahlt', cancelled: 'Storniert' }[status];
  }

  inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  checkedValue(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  cancelVorball(id: string): void {
    if (confirm(`Vorball-Bestellung ${id} wirklich stornieren? Die Karten werden wieder frei.`))
      void this.admin.vorballCancel(id);
  }

  readonly saleModes: { id: SaleMode; label: string; hint: string }[] = [
    {
      id: 'COMING_SOON',
      label: SALE_MODE_LABELS.COMING_SOON,
      hint: 'Niemand kann bestellen. Die Ticketseite zeigt „Der Ticketverkauf ist bald verfügbar.“',
    },
    {
      id: 'PRESALE',
      label: SALE_MODE_LABELS.PRESALE,
      hint: 'Nur wer einen gültigen, unbenutzten Presale-Link hat, kann bestellen. Jeder Link gilt für eine Bestellung.',
    },
    {
      id: 'PUBLIC',
      label: SALE_MODE_LABELS.PUBLIC,
      hint: 'Alle können bestellen – Gäste, HTL-Accounts und Maturant:innen, ohne Presale-Link.',
    },
  ];
  readonly modeHint = computed(
    () => this.saleModes.find((m) => m.id === this.admin.saleMode())?.hint ?? '',
  );
  /** Addresses of the last invite run that were not sent. */
  readonly inviteProblems = computed(() =>
    (this.admin.inviteResults() ?? []).filter(
      (r) => r.status === 'invalid' || r.status === 'failed',
    ),
  );
  readonly inviteSent = computed(
    () =>
      (this.admin.inviteResults() ?? []).filter((r) => r.status === 'sent' || r.status === 'resent')
        .length,
  );
  readonly copiedToken = signal<number | null>(null);
  private copyTimer: ReturnType<typeof setTimeout> | undefined;

  async sendInvites(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const field = form.elements.namedItem('emails') as HTMLTextAreaElement;
    if (await this.admin.sendInvites(field.value)) form.reset();
  }

  /** Vorball gratis links: addresses of the last run that were not sent, and how many were. */
  readonly vorballInviteProblems = computed(() =>
    (this.admin.vorballInviteResults() ?? []).filter(
      (r) => r.status === 'invalid' || r.status === 'failed',
    ),
  );
  readonly vorballInviteSent = computed(
    () =>
      (this.admin.vorballInviteResults() ?? []).filter(
        (r) => r.status === 'sent' || r.status === 'resent',
      ).length,
  );

  async sendVorballInvites(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const field = form.elements.namedItem('emails') as HTMLTextAreaElement;
    if (await this.admin.sendVorballInvites(field.value)) form.reset();
  }

  inviteProblem(r: PresaleInviteResult): string {
    return r.status === 'invalid'
      ? 'keine gültige Adresse'
      : (r.message ?? 'Versand fehlgeschlagen');
  }

  async copyLink(id: number, link: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      this.copiedToken.set(id);
      this.toast.show('Link kopiert!');
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.copiedToken.set(null), 2000);
    } catch {
      this.toast.show('Kopieren nicht möglich. Bitte den Link manuell markieren.');
    }
  }

  /** Route-resolved: whether the order list loaded. */
  readonly loaded = input(false);
  private readonly reloaded = signal(false);
  readonly reloading = signal(false);
  readonly ready = computed(
    () =>
      (this.loaded() || this.reloaded()) &&
      this.inventory.data() !== null &&
      this.admin.finance() !== null,
  );
  readonly hall = signal(0);
  readonly outlines = HALL_OUTLINES;

  readonly tabs: { id: AdminTab; icon: string; label: string }[] = [
    { id: 'overview', icon: 'chart', label: 'Übersicht' },
    { id: 'orders', icon: 'ticket', label: 'Bestellungen' },
    { id: 'seats', icon: 'seat', label: 'Sitzplätze & Preise' },
    { id: 'presale', icon: 'mail', label: 'Presale' },
    { id: 'vorball', icon: 'calendar', label: 'Vorball' },
    { id: 'tools', icon: 'download', label: 'Werkzeuge' },
  ];
  readonly views: { id: AdminView; label: string }[] = [
    { id: 'all', label: 'Alle' },
    { id: 'payment', label: 'Ausstehend' },
    { id: 'paid', label: 'Bezahlt' },
    { id: 'email', label: 'Wartet auf Mail' },
    { id: 'cancelled', label: 'Storniert' },
  ];

  readonly title = computed(
    () =>
      ({
        overview: 'Alles auf einen Blick.',
        orders: 'Bestellungen im Blick.',
        seats: 'Saal & Preise.',
        presale: 'Maturanten-Presale.',
        vorball: 'Vorball im Empire.',
        tools: 'Werkzeuge.',
      })[this.admin.tab()],
  );

  private readonly categories = computed(() => this.admin.finance()?.categories ?? []);
  /** Paid tickets of all categories. */
  readonly soldTickets = computed(() => this.categories().reduce((n, c) => n + c.paid, 0));
  readonly awaitingTickets = computed(() =>
    this.categories().reduce((n, c) => n + c.awaitingPayment, 0),
  );
  /** Held but not paid yet (payment outstanding or e-mail unconfirmed). */
  readonly bookedTickets = computed(() =>
    this.categories().reduce((n, c) => n + c.awaitingPayment + c.unconfirmed, 0),
  );
  readonly unconfirmedTickets = computed(() =>
    this.categories().reduce((n, c) => n + c.unconfirmed, 0),
  );
  readonly freeTickets = computed(() => this.categories().reduce((n, c) => n + c.free, 0));
  readonly capacity = computed(() => this.categories().reduce((n, c) => n + c.capacity, 0));
  private readonly standing = computed(() => this.categories().find((c) => c.type === 'standing'));
  /** Admission (standard) tickets held by non-cancelled orders, paid or not. */
  readonly admissionTickets = computed(() => {
    const c = this.standing();
    return c ? c.paid + c.awaitingPayment + c.unconfirmed : 0;
  });
  /** Hard limit of admission tickets (the Standard-Ticket quota). */
  readonly admissionCapacity = computed(() => this.standing()?.capacity ?? 0);
  /** Seat key `hall-table-seat` → the non-cancelled order holding it. */
  private readonly seatMap = computed(() => {
    const map = new Map<string, SeatState>();
    for (const order of this.admin.orders()) {
      if (order.status === 'cancelled') continue;
      for (const s of order.seats)
        map.set(`${s.hall}-${s.table}-${s.seat}`, { order, status: order.status });
    }
    return map;
  });

  readonly money = money;
  readonly count = count;
  readonly dateTime = dateTime;
  readonly saleModeLabels = SALE_MODE_LABELS;
  readonly ticketSummary = ticketSummary;
  readonly paymentMethodText = paymentMethodText;
  readonly isFree = isFree;
  readonly freeText = freeText;

  readonly dateOnly = dateOnly;

  /** `13:05` (Vienna). */
  time(iso: string): string {
    return dateTime(iso).split(', ')[1] ?? '';
  }

  /** `001001 – 001003` for a run of numbers, otherwise all of them. */
  ticketNumbers(o: Order): string {
    const nums = (o.tickets ?? []).map((t) => t.ticketNumber);
    const n = nums.map((x) => Number(x.replace(/\D/g, '')));
    const consecutive = n.every((v, i) => i === 0 || v === n[i - 1] + 1);
    return nums.length > 2 && consecutive
      ? `${nums[0]} – ${nums[nums.length - 1]}`
      : nums.join(', ');
  }

  /** `1 Ticket`, `3 Tickets`. */
  tickets(n: number): string {
    return `${count(n)} ${n === 1 ? 'Ticket' : 'Tickets'}`;
  }

  /** What still has to happen with an order, in a few words. */
  missing(o: Order): string {
    switch (o.status) {
      case 'email':
        return 'E-Mail-Bestätigung fehlt';
      case 'payment':
        return o.paymentDueAt
          ? `Zahlung fehlt · fällig bis ${dateOnly(o.paymentDueAt)}`
          : 'Zahlung fehlt';
      case 'paid':
        if (isFree(o)) return 'Nicht bezahlt – Komitee-Ticket (gratis)';
        return o.paymentMethod ? `Erledigt · ${paymentMethodText[o.paymentMethod]}` : 'Erledigt';
      default:
        return 'Storniert – nichts mehr zu tun';
    }
  }

  /** `1 Bestellung`, `3 Bestellungen`. */
  orders(n: number): string {
    return `${count(n)} ${n === 1 ? 'Bestellung' : 'Bestellungen'}`;
  }

  /** `Festsaal T2/P4, T2/P5` – compact, for the table. */
  seatList(o: Order): string {
    return o.seats
      .map((s) => `${this.inventory.halls()[s.hall]} T${s.table}/P${s.seat}`)
      .join(', ');
  }

  seatState(table: number, seat: number): SeatState | undefined {
    return this.seatMap().get(`${this.hall()}-${table}-${seat}`);
  }

  readonly seatView = (table: number, seat: number): SeatView => {
    const st = this.seatState(table, seat);
    return {
      cls: st ? 's-' + st.status : 'free',
      disabled: !st,
      pressed: null,
      label: this.seatTitle(table, seat),
    };
  };

  openSeat(table: number, seat: number): void {
    const st = this.seatState(table, seat);
    if (st) this.modal.open({ kind: 'admin-order', id: st.order.id });
  }

  seatTitle(table: number, seat: number): string {
    const place = `${this.inventory.halls()[this.hall()]}, Tisch ${table}, Platz ${seat}`;
    const st = this.seatState(table, seat);
    if (!st) return `${place}: frei`;
    const what =
      st.status === 'paid'
        ? 'bezahlt'
        : st.status === 'payment'
          ? 'gebucht, Zahlung offen'
          : 'reserviert, E-Mail unbestätigt';
    return `${place}: ${what} – ${st.order.name} (${st.order.id})`;
  }

  hallFree(hall: number): number {
    const taken = [...this.seatMap().keys()].filter((k) => k.startsWith(`${hall}-`)).length;
    return this.inventory.capacity(hall) - taken;
  }

  viewCount(view: AdminView): number {
    return view === 'all'
      ? this.admin.orders().length
      : this.admin.orders().filter((o) => o.status === view).length;
  }

  /** "Alle Bestellungen als CSV" (Werkzeuge): ignores the order list's search and filter. */
  exportAll(): void {
    this.admin.resetFilters();
    this.admin.exportCsv();
  }

  async reload(): Promise<void> {
    this.reloading.set(true);
    try {
      const [ok] = await Promise.all([this.admin.load(), this.inventory.load()]);
      this.reloaded.set(ok);
    } finally {
      this.reloading.set(false);
    }
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
