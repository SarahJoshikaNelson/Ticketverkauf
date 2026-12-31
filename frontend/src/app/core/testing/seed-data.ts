import { Inventory, Order, Seat } from '../models';

/** Sample orders for unit tests. */
export function seedOrders(): Order[] {
  const names = ['Alex M.', 'Lena S.', 'Noah W.', 'Mia H.', 'Paul F.', 'Emma K.', 'Luca B.', 'Anna R.', 'Elias T.', 'Sophie L.', 'Ben D.', 'Marie G.', 'Theo P.', 'Laura N.', 'Felix A.', 'Hannah C.', 'Leo V.', 'Clara Z.'];
  return names.map((name, i) => {
    const type = i % 3 === 0 ? 'seated' : 'standing';
    const qty = type === 'seated' ? 2 : (i % 4) + 1;
    const seats: Seat[] = type === 'seated' ? [1, 2].map((seat) => ({ hall: Math.floor(i / 6), table: 1 + Math.floor((i % 6) / 3), seat })) : [];
    return {
      id: `DEMO-${String(i + 1).padStart(3, '0')}`,
      name,
      email: `beispiel${i + 1}@example.invalid`,
      qty,
      standingQty: type === 'standing' ? qty : 0,
      seatedQty: type === 'seated' ? qty : 0,
      seats,
      printed: false,
      printFee: 0,
      amount: (type === 'seated' ? 45 : 35) * qty,
      ...(type === 'seated'
        ? { seatedAmount: 45 * qty, seatLines: [{ hall: Math.floor(i / 6), hallName: 'Saal', qty, unitPrice: 45 }] }
        : { standingUnitPrice: 35 }),
      studentTickets: 0,
      mode: i % 2 ? 'guest' : 'student',
      status: i < 11 ? 'paid' : i < 16 ? 'payment' : 'email',
      created: `2026-11-${20 + Math.floor(i / 3)}T${String(10 + (i % 9)).padStart(2, '0')}:00:00+01:00`,
    };
  });
}

export function inventoryFor(orders: Order[]): Inventory {
  const active = orders.filter((o) => o.status !== 'cancelled');
  return {
    halls: ['Festsaal', 'Spiegelsaal', 'Gartensaal'],
    prices: { standing: 35, standingStudent: 23, evening: 40, seats: [45, 45, 45] },
    standingCapacity: 600,
    tables: [0, 1, 2].flatMap((hall) =>
      [1, 2, 3, 4].map((number) => ({
        hall,
        number,
        label: null,
        sellable: true,
        x: number * 5,
        y: 3,
        rotation: 0,
        top: 2,
        right: 2,
        bottom: 2,
        left: 2,
      })),
    ),
    maxPerOrder: 6,
    maxSeatsPerOrder: 6,
    standingReserved: active.reduce((n, o) => n + o.standingQty, 0),
    occupiedSeats: active.flatMap((o) => o.seats),
    printedTicketFee: 1.5,
  };
}
