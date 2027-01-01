import {
  adminStats,
  countTickets,
  csvCell,
  filterOrders,
  isFree,
  ordersCsv,
  sumAmount,
  vorballCsv,
} from './format';
import { Order, VorballOrder } from './models';
import { seedOrders } from './testing/seed-data';

describe('format (prototype finance logic)', () => {
  it('computes the seed finance figures', () => {
    const s = adminStats(seedOrders());
    expect(sumAmount(s.paid)).toBe(920);
    expect(countTickets(s.paid)).toBe(24);
    expect(sumAmount(s.open)).toBe(495);
    expect(s.unverified.length).toBe(2);
  });

  it('ignores cancelled orders and never counts unverified e-mails as income', () => {
    const orders = seedOrders();
    orders[0].status = 'cancelled';
    orders[17].amount = 10_000;
    const s = adminStats(orders);
    expect(s.active.length).toBe(17);
    expect(sumAmount(s.paid)).toBe(920 - 90);
    expect(sumAmount(s.open)).toBe(495);
  });

  it('filters by status and search term, newest first', () => {
    const orders = seedOrders();
    expect(filterOrders(orders, 'alex', 'paid').map((o) => o.id)).toEqual(['DEMO-001']);
    expect(filterOrders(orders, 'keine-buchung', 'paid')).toEqual([]);
    expect(filterOrders(orders, '', 'all')[0].id).toBe('DEMO-018');
  });

  it('escapes CSV cells and neutralises formulas', () => {
    expect(csvCell('=1+1')).toBe(`"'=1+1"`);
    expect(csvCell('A"B')).toBe('"A""B"');
    const csv = ordersCsv(seedOrders().slice(0, 1), ['Festsaal', 'Spiegelsaal', 'Gartensaal']);
    expect(csv.startsWith('﻿"Buchungsnummer"')).toBe(true);
    expect(csv).toContain('"Festsaal · Tisch 1 · 2 Plätze"');
    expect(csv).toContain('"90,00"');
  });

  it('finds orders by ticket number and exports the ticket numbers', () => {
    const order: Order = {
      ...seedOrders()[0],
      tickets: [
        { ticketNumber: '001001', category: 'seated', printedTicket: false },
        { ticketNumber: '001002', category: 'seated', printedTicket: false },
      ],
    };
    expect(filterOrders([order], '001002', 'all').map((o) => o.id)).toEqual(['DEMO-001']);
    const csv = ordersCsv([order], ['Festsaal']);
    expect(csv).toContain('"Zahlungsart";"Tatsächlich bezahlt";"Ticket-Nummern"');
    expect(csv).not.toContain('Check-in');
    expect(csv).toContain('"001001 | 001002"');
  });

  it('marks committee orders as free and not paid in the CSV', () => {
    const order: Order = {
      ...seedOrders()[0],
      status: 'paid',
      paidAt: '2026-12-27T10:00:00+01:00',
      paymentMethod: 'committee',
    };
    expect(isFree(order)).toBe(true);
    expect(isFree({ ...order, paymentMethod: 'cash' })).toBe(false);
    const csv = ordersCsv([order], ['Festsaal']);
    expect(csv).toContain('"Gratis · Komitee"');
    expect(csv).toContain('"Komitee (gratis)";"0,00 (gratis, nicht bezahlt)"');
  });

  it('exports Vorball orders with the Verwendungszweck and the pickup', () => {
    const order: VorballOrder = {
      id: 'VORBALL-2026-ABC234',
      firstName: 'Vera',
      lastName: 'Vorball',
      email: 'vera@example.invalid',
      quantityEvent: 2,
      quantitySeason: 1,
      unitPriceEvent: 8,
      unitPriceSeason: 10,
      totalAmount: 26,
      status: 'paid',
      pickedUp: true,
      createdAt: '2026-12-23T10:00:00+01:00',
      paidAt: '2026-12-24T10:00:00+01:00',
      paymentMethod: 'transfer',
    };
    const csv = vorballCsv([order]);
    expect(csv.startsWith('\uFEFF"Referenz";"Vorname"')).toBe(true);
    expect(csv).toContain(
      '"VORBALL-2026-ABC234";"Vera";"Vorball";"vera@example.invalid";"2";"1";"26,00";"Vera Vorball VORBALL-2026-ABC234";"Bezahlt"',
    );
    expect(csv).toContain('"Ja"');
  });
});
