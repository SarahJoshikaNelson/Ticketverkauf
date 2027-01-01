import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AdminStore } from '../core/admin.store';
import { InventoryStore } from '../core/inventory.store';
import { AdminStats, Order } from '../core/models';
import { inventoryFor, seedOrders } from '../core/testing/seed-data';
import { AdminPage } from './admin.page';

/** Text with the non-breaking spaces of the euro format ("€ 1.240,00") as plain spaces. */
const text = (n: Element) => n.textContent!.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

const stats: AdminStats = {
  paidRevenue: 1240,
  pendingRevenue: 310.5,
  expectedRevenue: 1550.5,
  unconfirmedRevenue: 90,
  ordersPaid: 11,
  ordersAwaitingPayment: 5,
  ordersUnconfirmed: 2,
  ordersCancelled: 1,
  categories: [
    {
      type: 'standing',
      name: 'Standard-Ticket',
      unitPrice: 25,
      capacity: 1104,
      paid: 30,
      awaitingPayment: 8,
      unconfirmed: 1,
      free: 1065,
      paidRevenue: 748,
      pendingRevenue: 200,
    },
    {
      type: 'seated',
      name: 'Sitzplatz-Ticket',
      unitPrice: 45,
      capacity: 96,
      paid: 10,
      awaitingPayment: 2,
      unconfirmed: 2,
      free: 82,
      paidRevenue: 450,
      pendingRevenue: 90,
    },
  ],
  printed: { fee: 1.5, tickets: 30, paidTickets: 28, paidRevenue: 42, pendingRevenue: 20.5 },
  plannedTickets: 1800,
  committee: { orders: 0, tickets: 0, seats: 0 },
};

describe('Admin panel', () => {
  let http: HttpTestingController;
  let admin: AdminStore;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [AdminPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    admin = TestBed.inject(AdminStore);
    TestBed.inject(InventoryStore).data.set(inventoryFor(seedOrders()));
  });

  afterEach(() => http.verify());

  function render(orders: Order[] = seedOrders()) {
    const fixture = TestBed.createComponent(AdminPage);
    fixture.componentRef.setInput('loaded', true);
    fixture.detectChanges(); // the store forgets data for non-admins once; set it afterwards
    admin.orders.set(orders);
    admin.finance.set(stats);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const tab = (label: string) => {
      [...el.querySelectorAll<HTMLButtonElement>('.side-link')]
        .find((b) => text(b) === label)!
        .click();
      fixture.detectChanges();
    };
    return { fixture, el, tab };
  }

  it('loads the orders and the exact server totals together', async () => {
    const loading = admin.load();
    http.expectOne((r) => r.url.endsWith('/admin/orders')).flush(seedOrders());
    http.expectOne((r) => r.url.endsWith('/admin/stats')).flush(stats);
    expect(await loading).toBe(true);
    expect(admin.finance()?.expectedRevenue).toBe(1550.5);
  });

  it('overview: paid, outstanding and expected revenue first, then tickets and what needs doing', () => {
    const { el } = render();
    const kpis = [...el.querySelectorAll('.finance-kpis .metric')].map((m) => [
      text(m.querySelector('.metric-label')!),
      text(m.querySelector('strong')!),
    ]);
    expect(kpis).toEqual([
      ['Einnahmen bezahlt', '€ 1.240,00'],
      ['Offen / Ausstehend', '7 Bestellungen'],
      ['Verkaufte Tickets', '40 / 1.200'],
      ['Gedruckte Tickets', '30'],
    ]);
    expect(text(el.querySelector('.kpi-printed small')!)).toBe(
      '28 bezahlt · 2 offen · zum Abholen',
    );
    expect(text(el)).not.toContain('Gesamtumsatz erwartet');
    expect(text(el.querySelector('.finance-kpis .kpi-pending')!)).not.toContain('€');
    expect([...el.querySelectorAll('.kpi-missing li')].map(text)).toEqual([
      '5 Zahlung fehlt (10 Tickets)',
      '2 E-Mail-Bestätigung fehlt (3 Tickets)',
    ]);

    // Quick actions: how many and what is missing, no prices
    const alerts = [...el.querySelectorAll('.admin-alert')].map(text);
    expect(alerts[0]).toContain('5 Bestellungen (10 Tickets) – Zahlung fehlt noch');
    expect(alerts[1]).toContain('2 Bestellungen (3 Tickets) – E-Mail-Bestätigung fehlt noch');
    expect(alerts.join(' ')).not.toContain('€');

    const rows = [...el.querySelectorAll('.revenue-table tbody tr')].map((r) =>
      [...r.querySelectorAll('td')].map((td) => text(td)),
    );
    expect(rows[0]).toEqual([
      'Standard-Ticket€ 25,00 pro Ticket',
      '30',
      '9',
      '1.065 / 1.104',
      '€ 748,00',
    ]);
    // No printed-card row any more
    expect(rows.map((r) => r[0])).toEqual([
      'Standard-Ticket€ 25,00 pro Ticket',
      'Sitzplatz (Aufpreis)ab € 45,00 pro Platz',
      'Gesamt',
    ]);
    expect(rows.at(-1)).toEqual(['Gesamt', '40', '13', '1.147 / 1.200', '€ 1.240,00']);
    expect(text(el.querySelector('.revenue-table')!)).not.toContain('Gedruckte');
  });

  it('warns once more admission tickets are sold than planned', () => {
    const { fixture, el } = render();
    expect(el.querySelector('.admin-alert.over-plan')).toBeNull(); // 39 of 1800 planned

    admin.finance.set({ ...stats, plannedTickets: 30 });
    fixture.detectChanges();
    const warning = el.querySelector('.admin-alert.over-plan')!;
    expect(text(warning)).toContain('Achtung: 39 Tickets verkauft');
    expect(text(warning)).toContain('geplant waren höchstens 30');
    expect(text(warning)).toContain('Absolutes Maximum: 1.104');
  });

  it('shows committee tickets as free in the paid revenue card', () => {
    const { fixture, el } = render();
    expect(el.querySelector('.kpi-committee')).toBeNull();
    admin.finance.set({ ...stats, committee: { orders: 2, tickets: 3, seats: 0 } });
    fixture.detectChanges();
    expect(text(el.querySelector('.kpi-committee')!)).toBe('davon 3 Tickets Komitee (gratis, 0 €)');
  });

  it('a quick action opens the order list filtered to "Ausstehend"', () => {
    const { el, fixture } = render();
    el.querySelector<HTMLButtonElement>('button.admin-alert')!.click();
    fixture.detectChanges();
    expect(admin.tab()).toBe('orders');
    expect(admin.filter()).toBe('payment');
    const active = el.querySelector('.view-tabs .pill.active')!;
    expect(text(active)).toBe('Ausstehend 5');
    expect(el.querySelectorAll('#order-rows tr').length).toBe(5);
    // One main action per row; cancelling lives in the detail dialog
    const actions = [...el.querySelectorAll('#order-rows tr')[0].querySelectorAll('button')];
    expect(actions.map(text)).toEqual(['Als bezahlt markieren', 'Details']);
  });

  it('orders: status chips incl. "Storniert", search by name, e-mail or payment reference', () => {
    const orders = seedOrders();
    orders[0] = { ...orders[0], status: 'cancelled' };
    orders[12] = {
      ...orders[12],
      payment: {
        iban: 'AT00',
        bic: 'X',
        recipient: 'Ball',
        amount: 70,
        reference: 'BALL-2026-1042',
        purpose: 'x',
        epcQrPayload: 'x',
      },
    };
    const { el, fixture, tab } = render(orders);
    tab('Bestellungen');
    expect([...el.querySelectorAll('.view-tabs .pill')].map(text)).toEqual([
      'Alle 18',
      'Ausstehend 5',
      'Bezahlt 10',
      'Wartet auf Mail 2',
      'Storniert 1',
    ]);
    expect([...el.querySelectorAll('.orders-table th')].map(text)).toEqual([
      'Bestellung',
      'Tickets',
      'Gekauft',
      'Betrag',
      'Status · was fehlt',
      'Aktionen',
    ]);
    // Every row says what is still missing
    admin.filter.set('payment');
    fixture.detectChanges();
    const open = el.querySelector('#order-rows tr')!;
    expect(text(open.querySelector('.missing')!)).toBe('Zahlung fehlt');
    expect(open.querySelector('.missing.warn')).not.toBeNull();
    expect([...open.querySelectorAll('.qty-chip')].map(text).length).toBeGreaterThan(0);
    admin.filter.set('email');
    fixture.detectChanges();
    expect(text(el.querySelector('#order-rows .missing')!)).toBe('E-Mail-Bestätigung fehlt');
    admin.filter.set('all');

    admin.search.set('2026-1042');
    fixture.detectChanges();
    const rows = el.querySelectorAll('#order-rows tr');
    expect(rows.length).toBe(1);
    expect(text(rows[0].querySelector('td')!)).toContain('BALL-2026-1042');

    admin.search.set('niemand');
    fixture.detectChanges();
    expect(text(el.querySelector('#order-rows')!)).toBe('Keine Bestellung passt zu „niemand“.');
  });

  it('orders show printed or digital, ticket numbers and the purchase and payment dates', () => {
    const orders = seedOrders();
    orders[0] = {
      ...orders[0],
      printed: true,
      created: '2026-12-14T19:05:00+01:00',
      paidAt: '2026-12-16T10:00:00+01:00',
      paymentMethod: 'cash',
      tickets: [
        { ticketNumber: '000007', category: 'seated', printedTicket: true },
        { ticketNumber: '000008', category: 'seated', printedTicket: true },
        { ticketNumber: '000009', category: 'seated', printedTicket: true },
      ],
    };
    const { el, fixture, tab } = render(orders);
    tab('Bestellungen');
    admin.search.set(orders[0].id);
    fixture.detectChanges();
    const cells = [...el.querySelectorAll('#order-rows tr')[0].querySelectorAll('td')];
    expect([...cells[1].querySelectorAll('.qty-chip')].map(text)).toEqual([
      '2 × Sitzplatz',
      'Gedruckt',
    ]);
    expect(text(cells[1].querySelector('.ticket-numbers')!)).toBe('Ticket-Nr. 000007 – 000009');
    expect(cells[2].firstChild!.textContent!.trim()).toBe('14.12.2026');
    expect([...cells[2].querySelectorAll('small')].map(text)).toEqual([
      '19:05 Uhr',
      'Bezahlt 16.12.2026',
    ]);
    expect(text(cells[4].querySelector('.missing')!)).toBe('Erledigt · Bar');

    admin.search.set(orders[1].id);
    fixture.detectChanges();
    expect(text(el.querySelector('#order-rows .qty-chip:last-child')!)).toBe('Nur digital');
  });

  it('seats & prices and tools are separate tabs; there is no "delete everything" button', () => {
    const { el, tab } = render();
    tab('Sitzplätze & Preise');
    expect(el.querySelector('.hall-plan')).not.toBeNull();
    expect(text(el)).toContain('Preise & Kontingente');

    tab('Werkzeuge');
    const buttons = [...el.querySelectorAll('.tools-grid button')].map(text);
    expect(buttons).toEqual([
      'Alle Bestellungen als CSV',
      'Vorball-Bestellungen als CSV',
      'Gedruckte Tickets als PDF herunterladen',
    ]);
    expect(el.querySelector('.danger-zone')).toBeNull();
    expect(text(el)).not.toContain('Zahlungen abgleichen');
  });
});
