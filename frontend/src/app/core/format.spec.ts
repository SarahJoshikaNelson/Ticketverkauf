import { adminStats, countTickets, csvCell, filterOrders, ordersCsv, sumAmount } from './format';
import { Order } from './models';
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
    expect(csv).toContain('"Festsaal · Tisch 1 · Platz 1 | Festsaal · Tisch 1 · Platz 2"');
    expect(csv).toContain('"90,00"');
  });

  it('finds orders by ticket number and exports the ticket numbers', () => {
    const order: Order = {
      ...seedOrders()[0],
      tickets: [
        { ticketNumber: 'CARS-0001', category: 'seated', printedTicket: false },
        { ticketNumber: 'CARS-0002', category: 'seated', printedTicket: false },
      ],
    };
    expect(filterOrders([order], 'cars-0002', 'all').map((o) => o.id)).toEqual(['DEMO-001']);
    const csv = ordersCsv([order], ['Festsaal']);
    expect(csv).toContain('"Zahlungsart";"Ticket-Nummern"');
    expect(csv).not.toContain('Check-in');
    expect(csv).toContain('"CARS-0001 | CARS-0002"');
  });
});
