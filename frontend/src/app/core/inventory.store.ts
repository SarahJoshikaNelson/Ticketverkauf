import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { seatsByTable, tableKey, tableSeatsLabel } from './format';
import { Inventory, Seat, TableLayout, TableSeats, TicketType } from './models';

/** Server-side ticket inventory. Pending (unverified) reservations already hold their tickets. */
@Injectable({ providedIn: 'root' })
export class InventoryStore {
  private readonly api = inject(ApiService);
  readonly data = signal<Inventory | null>(null);

  private readonly inv = computed(() => this.data() as Inventory);
  readonly halls = computed(() => this.inv().halls);
  readonly prices = computed(() => this.inv().prices);
  /** Tables of each hall, indexed like `halls`. */
  private readonly tablesByHall = computed(() => {
    const byHall: TableLayout[][] = this.halls().map(() => []);
    for (const t of this.inv().tables) byHall[t.hall]?.push(t);
    return byHall;
  });
  readonly seatedCapacity = computed(() =>
    this.inv().tables.reduce((n, t) => n + sellableSeats(t), 0),
  );
  readonly maxPerOrder = computed(() => this.inv().maxPerOrder);
  readonly maxSeatsPerOrder = computed(() => this.inv().maxSeatsPerOrder ?? this.inv().maxPerOrder);
  /** Cheapest seat surcharge ("Sitzplatz ab …"). */
  readonly lowestSeatPrice = computed(() => {
    const prices = (this.inv().prices.seats ?? []).filter((p): p is number => p != null);
    return prices.length ? Math.min(...prices) : 0;
  });

  /** Seat surcharge per seat in a hall. */
  seatPrice(hall: number): number {
    return this.inv().prices.seats?.[hall] ?? 0;
  }
  readonly printedTicketFee = computed(() => this.inv().printedTicketFee);
  /** Occupied seats per `hall-table` (this browser's own holds are not counted by the server). */
  private readonly occupiedByTable = computed(() => {
    const counts = new Map<string, number>();
    for (const s of this.inv().occupiedSeats)
      counts.set(tableKey(s), (counts.get(tableKey(s)) ?? 0) + 1);
    return counts;
  });

  /** Loads fresh inventory. Keeps the last good data and returns false if the server is unreachable. */
  async load(): Promise<boolean> {
    try {
      this.data.set(await this.api.inventory());
      return true;
    } catch {
      return false;
    }
  }

  remaining(type: TicketType, hall: number | null = null): number {
    const inv = this.inv();
    if (type === 'standing') return Math.max(0, inv.standingCapacity - inv.standingReserved);
    const capacity = hall === null ? this.seatedCapacity() : this.capacity(hall);
    const reserved = inv.occupiedSeats.filter((s) => hall === null || s.hall === hall).length;
    return Math.max(0, capacity - reserved);
  }

  tables(hall: number): TableLayout[] {
    return this.tablesByHall()[hall] ?? [];
  }

  /** Seats for sale in a hall. */
  capacity(hall: number): number {
    return this.tables(hall).reduce((n, t) => n + sellableSeats(t), 0);
  }

  /** Seats taken at a table. */
  occupiedAt(hall: number, table: number): number {
    return this.occupiedByTable().get(tableKey({ hall, table })) ?? 0;
  }

  /** Seats still free at a table (0 for unknown or unsold tables). */
  freeAt(hall: number, table: number): number {
    const t = this.tables(hall).find((x) => x.number === table);
    return t ? Math.max(0, sellableSeats(t) - this.occupiedAt(hall, table)) : 0;
  }

  /** `Bildersaal · Tisch 4 · 2 Plätze` */
  tableSeatsLabel(t: TableSeats): string {
    return tableSeatsLabel(t, this.halls());
  }

  /** An order's assigned seats as one label per table. */
  seatLabels(seats: Seat[]): string[] {
    return seatsByTable(seats).map((t) => this.tableSeatsLabel(t));
  }
}

export function seatCount(t: TableLayout): number {
  return t.top + t.right + t.bottom + t.left;
}

const sellableSeats = (t: TableLayout): number => (t.sellable ? seatCount(t) : 0);
