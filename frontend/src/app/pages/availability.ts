import { count } from '../core/format';
import { InventoryStore } from '../core/inventory.store';
import { TicketType } from '../core/models';

/** Template helpers shared by the home and booking pages (prototype: availabilityLabel/Overview). */
export function availabilityView(inv: InventoryStore) {
  return {
    remaining: (type: TicketType) => inv.remaining(type),
    count: (type: TicketType) => count(inv.remaining(type)),
    unitLabel: (type: TicketType, n: number) =>
      type === 'standing'
        ? n === 1
          ? 'Standard-Ticket'
          : 'Standard-Tickets'
        : n === 1
          ? 'Sitzplatz-Ticket'
          : 'Sitzplatz-Tickets',
  };
}
