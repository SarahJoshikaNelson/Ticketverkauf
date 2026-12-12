import { InventoryStore } from '../core/inventory.store';
import { TicketType } from '../core/models';

/** Template helpers shared by the home and booking pages (prototype: availabilityLabel/Overview). */
export function availabilityView(inv: InventoryStore) {
  return {
    remaining: (type: TicketType) => inv.remaining(type),
    unitLabel: (type: TicketType, n: number) =>
      type === 'standing' ? (n === 1 ? 'Stehplatz' : 'Stehplätze') : n === 1 ? 'Sitzplatz' : 'Sitzplätze',
  };
}
