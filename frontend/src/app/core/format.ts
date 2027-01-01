import {
  Order,
  OrderStatus,
  PaymentMethod,
  Seat,
  TableSeats,
  TicketType,
  VorballOrder,
} from './models';

const euro = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' });
const dayMonth = new Intl.DateTimeFormat('de-AT', { day: '2-digit', month: '2-digit' });

const viennaDateTime = new Intl.DateTimeFormat('de-AT', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Vienna',
});

export const money = (value: number): string => euro.format(value);

/** Ticket counts with a dot as thousands separator (`1200` → `1.200`); de-AT would use a narrow space. */
const counter = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
export const count = (value: number): string => counter.format(value);

/** `2026-12-14T20:15:00+01:00` → `14.12.2026, 20:15` (Vienna time). */
export const dateTime = (iso: string): string => viennaDateTime.format(new Date(iso));

const viennaDate = new Intl.DateTimeFormat('de-AT', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Europe/Vienna',
});
const viennaClock = new Intl.DateTimeFormat('de-AT', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Vienna',
});

/** `2026-12-22T23:59:59+01:00` → `22.12.2026` (Vienna date). */
export const dateOnly = (iso: string | number | Date): string => viennaDate.format(new Date(iso));

/** `2027-01-16T18:42:00Z` → `19:42` (Vienna time). */
export const timeOnly = (iso: string): string => viennaClock.format(new Date(iso));

/** `2027-01-10T18:00:00+01:00` → `10.01.2027 um 18:00 Uhr`. */
export const dateAtTime = (iso: string): string =>
  `${viennaDate.format(new Date(iso))} um ${viennaClock.format(new Date(iso))} Uhr`;

/** The Vienna calendar date `days` after `from` (as the backend computes the payment due date). */
export function viennaDatePlusDays(from: number, days: number): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: 'Europe/Vienna',
    })
      .formatToParts(new Date(from))
      .map((p) => [p.type, p.value]),
  );
  const d = new Date(
    Date.UTC(Number(parts['year']), Number(parts['month']) - 1, Number(parts['day']) + days, 12),
  );
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
}

export const paymentMethodText: Record<PaymentMethod, string> = {
  transfer: 'Überweisung',
  cash: 'Bar',
  committee: 'Komitee (gratis)',
};

export const shortDate = (isoDay: string): string =>
  dayMonth.format(new Date(isoDay + 'T12:00:00'));

export const tableKey = (t: { hall: number; table: number }): string => `${t.hall}-${t.table}`;

/** `Bildersaal · Tisch 4 · 2 Plätze` */
export const tableSeatsLabel = (t: TableSeats, halls: string[]): string =>
  `${halls[t.hall]} · Tisch ${t.table} · ${t.qty} ${t.qty === 1 ? 'Platz' : 'Plätze'}`;

/** Assigned seats counted per table, in the order the tables first appear. */
export function seatsByTable(seats: Seat[]): TableSeats[] {
  const byTable = new Map<string, TableSeats>();
  for (const s of seats) {
    const key = tableKey(s);
    const t = byTable.get(key) ?? { hall: s.hall, table: s.table, qty: 0 };
    byTable.set(key, { ...t, qty: t.qty + 1 });
  }
  return [...byTable.values()];
}

/** Tables grouped by hall (in hall order, tables in the order they were chosen). */
export function tableGroups(
  tables: TableSeats[],
  halls: string[],
): { hall: string; tables: TableSeats[] }[] {
  return [...new Set(tables.map((t) => t.hall))]
    .sort((a, b) => a - b)
    .map((hall) => ({ hall: halls[hall] ?? '', tables: tables.filter((t) => t.hall === hall) }));
}

export const typeLabel = (type: TicketType): string =>
  type === 'seated' ? 'Sitzplatz' : 'Standard-Ticket';

/** `2 × Standard-Ticket + 3 × Sitzplatz` (only the kinds the order contains). */
export const ticketSummary = (o: Pick<Order, 'standingQty' | 'seatedQty'>): string =>
  [
    o.standingQty > 0 ? `${o.standingQty} × ${typeLabel('standing')}` : '',
    o.seatedQty > 0 ? `${o.seatedQty} × ${typeLabel('seated')}` : '',
  ]
    .filter(Boolean)
    .join(' + ');

/** Tickets of one kind in an order (or all of them). */
export const ticketsOf = (o: Order, type: TicketType | null): number =>
  type === null ? o.qty : type === 'standing' ? o.standingQty : o.seatedQty;

/** Paid without money: committee tickets (Maturaball only). */
export const isFree = (o: { status: string; paymentMethod?: PaymentMethod | null }): boolean =>
  o.status === 'paid' && o.paymentMethod === 'committee';

/** Badge text of a free order. */
export const freeText = (_method?: PaymentMethod | null): string => 'Gratis · Komitee';

export const statusText: Record<OrderStatus, string> = {
  email: 'E-Mail unbestätigt',
  payment: 'Zahlung offen',
  paid: 'Bezahlt',
  cancelled: 'Storniert',
};

export const countTickets = (orders: Order[]): number => orders.reduce((sum, o) => sum + o.qty, 0);
export const sumAmount = (orders: Order[]): number => orders.reduce((sum, o) => sum + o.amount, 0);

/** Order groups the finance dashboard is built from. Pending e-mails never count as income. */
export function adminStats(orders: Order[]) {
  const active = orders.filter((o) => o.status !== 'cancelled');
  return {
    active,
    confirmed: active.filter((o) => o.status === 'paid' || o.status === 'payment'),
    paid: active.filter((o) => o.status === 'paid'),
    open: active.filter((o) => o.status === 'payment'),
    unverified: active.filter((o) => o.status === 'email'),
  };
}

/**
 * Status filter plus case-insensitive search over booking number, payment reference, name, e-mail and
 * ticket numbers; newest first. Paid orders are
 * sorted by payment date (newest first), all others by order date.
 */
export function filterOrders(
  orders: Order[],
  search: string,
  filter: OrderStatus | 'all',
): Order[] {
  const term = search.toLocaleLowerCase('de-AT');
  const time = (o: Order) => Date.parse(filter === 'paid' && o.paidAt ? o.paidAt : o.created);
  return orders
    .map((o, i) => ({ o, i }))
    .filter(
      ({ o }) =>
        (filter === 'all' || o.status === filter) &&
        (!term ||
          `${o.id} ${o.payment?.reference ?? ''} ${o.name} ${o.email} ${(o.tickets ?? []).map((t) => t.ticketNumber).join(' ')}`
            .toLocaleLowerCase('de-AT')
            .includes(term)),
    )
    .sort((a, b) => time(b.o) - time(a.o) || b.i - a.i)
    .map(({ o }) => o);
}

export interface TicketCounts {
  /** Tickets of paid orders. */
  paid: number;
  /** Confirmed by e-mail, payment outstanding. */
  payment: number;
  /** E-mail not confirmed yet (still holds the tickets). */
  email: number;
  free: number;
  capacity: number;
  /** Printed tickets among all non-cancelled orders, and among the paid ones. */
  printed: number;
  printedPaid: number;
}

/** Sold / reserved / free tickets of one type (or all, with `type` null). */
export function ticketCounts(
  orders: Order[],
  type: TicketType | null,
  capacity: number,
): TicketCounts {
  const own = orders.filter((o) => o.status !== 'cancelled' && ticketsOf(o, type) > 0);
  const sum = (list: Order[]) => list.reduce((n, o) => n + ticketsOf(o, type), 0);
  const qty = (status: OrderStatus) => sum(own.filter((o) => o.status === status));
  const paid = qty('paid');
  const payment = qty('payment');
  const email = qty('email');
  return {
    paid,
    payment,
    email,
    free: Math.max(0, capacity - paid - payment - email),
    capacity,
    printed: sum(own.filter((o) => o.printed)),
    printedPaid: sum(own.filter((o) => o.printed && o.status === 'paid')),
  };
}

/** Quotes a CSV cell and neutralises spreadsheet formula injection. */
export function csvCell(value: unknown): string {
  let safe = String(value ?? '');
  if (/^[=+\-@\t\r\n]/.test(safe)) safe = "'" + safe;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function ordersCsv(orders: Order[], halls: string[]): string {
  const rows: unknown[][] = [
    [
      'Buchungsnummer',
      'Name',
      'E-Mail',
      'Zugang',
      'Tickets',
      'Standard-Tickets',
      'Sitzplätze',
      'Anzahl gesamt',
      'Gedruckte Ballkarten',
      'Druckaufpreis EUR',
      'Betrag EUR',
      'Status',
      'Plätze',
      'Bestellt',
      'Bezahlt am',
      'Zahlungsart',
      'Tatsächlich bezahlt',
      'Ticket-Nummern',
      'HTL-Schüler-Tickets',
    ],
    ...orders.map((o) => [
      o.id,
      o.name,
      o.email,
      o.mode === 'student' ? 'Schüler' : 'Gast',
      ticketSummary(o),
      o.standingQty,
      o.seatedQty,
      o.qty,
      o.printed ? 'Ja' : 'Nein',
      o.printFee.toFixed(2).replace('.', ','),
      o.amount.toFixed(2).replace('.', ','),
      isFree(o) ? freeText(o.paymentMethod) : statusText[o.status],
      seatsByTable(o.seats)
        .map((t) => tableSeatsLabel(t, halls))
        .join(' | '),
      o.created,
      o.paidAt ?? '',
      o.paymentMethod ? paymentMethodText[o.paymentMethod] : '',
      o.status !== 'paid'
        ? ''
        : isFree(o)
          ? '0,00 (gratis, nicht bezahlt)'
          : o.amount.toFixed(2).replace('.', ','),
      (o.tickets ?? []).map((t) => t.ticketNumber).join(' | '),
      o.studentTickets ?? 0,
    ]),
  ];
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}

/** Vorball orders for Excel (semicolon-separated, BOM): who transferred what, and the pickup. */
export function vorballCsv(orders: VorballOrder[]): string {
  const euro = (v: number) => v.toFixed(2).replace('.', ',');
  const status: Record<VorballOrder['status'], string> = {
    awaiting_email: 'Wartet auf Mail',
    awaiting_payment: 'Überweisung offen',
    paid: 'Bezahlt',
    cancelled: 'Storniert',
  };
  const rows: unknown[][] = [
    [
      'Referenz',
      'Vorname',
      'Nachname',
      'E-Mail',
      'Vorball-Tickets',
      'Saison-Tickets',
      'Betrag EUR',
      'Verwendungszweck',
      'Status',
      'Bestellt',
      'Zahlbar bis',
      'Bezahlt am',
      'Abgeholt',
      'Abgeholt am',
    ],
    ...orders.map((o) => [
      o.id,
      o.firstName,
      o.lastName,
      o.email,
      o.quantityEvent,
      o.quantitySeason,
      euro(o.totalAmount),
      o.payment?.purpose ?? `${o.firstName} ${o.lastName} ${o.id}`,
      status[o.status],
      o.createdAt,
      o.paymentDueAt ?? '',
      o.paidAt ?? '',
      o.pickedUp ? 'Ja' : 'Nein',
      o.pickedUpAt ?? '',
    ]),
  ];
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}

export const SCHOOL_EMAIL = /^[^@\s]+@(?:[a-z0-9-]+\.)*htl-leonding\.ac\.at$/i;

export function scrollTop(): void {
  window.scrollTo({ top: 0, behavior: 'instant' });
}
