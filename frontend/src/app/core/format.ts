import { Order, OrderStatus, Seat, TicketType } from './models';

const euro = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' });
const dayMonth = new Intl.DateTimeFormat('de-AT', { day: '2-digit', month: '2-digit' });

export const money = (value: number): string => euro.format(value);

export const shortDate = (isoDay: string): string => dayMonth.format(new Date(isoDay + 'T12:00:00'));

export const seatLabel = (seat: Seat, halls: string[]): string =>
  `${halls[seat.hall]} · Tisch ${seat.table} · Platz ${seat.seat}`;

export const seatKey = (s: Seat): string => `${s.hall}-${s.table}-${s.seat}`;

export const typeLabel = (type: TicketType): string => (type === 'seated' ? 'Sitzplatz-Ticket' : 'Standard-Ticket');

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

/** Status filter plus case-insensitive search over id, name and e-mail; newest first. */
export function filterOrders(orders: Order[], search: string, filter: OrderStatus | 'all'): Order[] {
  const term = search.toLocaleLowerCase('de-AT');
  return orders
    .filter(
      (o) =>
        (filter === 'all' || o.status === filter) &&
        (!term || `${o.id} ${o.name} ${o.email}`.toLocaleLowerCase('de-AT').includes(term)),
    )
    .slice()
    .reverse();
}

/** Quotes a CSV cell and neutralises spreadsheet formula injection. */
export function csvCell(value: unknown): string {
  let safe = String(value ?? '');
  if (/^[=+\-@\t\r\n]/.test(safe)) safe = "'" + safe;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function ordersCsv(orders: Order[], halls: string[]): string {
  const rows: unknown[][] = [
    ['Buchungsnummer', 'Name', 'E-Mail', 'Zugang', 'Ticketart', 'Anzahl', 'Betrag EUR', 'Status', 'Plätze', 'Erstellt', 'Datenart'],
    ...orders.map((o) => [
      o.id,
      o.name,
      o.email,
      o.mode === 'student' ? 'Schüler' : 'Gast',
      typeLabel(o.type),
      o.qty,
      o.amount.toFixed(2).replace('.', ','),
      statusText[o.status],
      o.seats.map((s) => seatLabel(s, halls)).join(' | '),
      o.created,
      o.seed ? 'Beispiel' : 'Demo-Buchung',
    ]),
  ];
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}

export const SCHOOL_EMAIL = /^[^@\s]+@(?:[a-z0-9-]+\.)*htl-leonding\.ac\.at$/i;

export function scrollTop(): void {
  window.scrollTo({ top: 0, behavior: 'instant' });
}
