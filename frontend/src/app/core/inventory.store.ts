import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { seatKey, seatLabel } from './format';
import { Inventory, Seat, TicketType } from './models';

/** Server-side ticket inventory. Pending (unverified) reservations already hold their tickets. */
@Injectable({ providedIn: 'root' })
export class InventoryStore {
  private readonly api = inject(ApiService);
  readonly data = signal<Inventory | null>(null);

  private readonly inv = computed(() => this.data() as Inventory);
  readonly halls = computed(() => this.inv().halls);
  readonly prices = computed(() => this.inv().prices);
  readonly tables = computed(() => range(this.inv().tablesPerHall));
  readonly seatNumbers = computed(() => range(this.inv().seatsPerTable));
  readonly seatsPerHall = computed(() => this.inv().tablesPerHall * this.inv().seatsPerTable);
  readonly seatedCapacity = computed(() => this.halls().length * this.seatsPerHall());
  readonly maxPerOrder = computed(() => this.inv().maxPerOrder);
  readonly printedTicketFee = computed(() => this.inv().printedTicketFee);
  private readonly occupied = computed(() => new Set(this.inv().occupiedSeats.map(seatKey)));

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
    const capacity = hall === null ? this.seatedCapacity() : this.seatsPerHall();
    const reserved = inv.occupiedSeats.filter((s) => hall === null || s.hall === hall).length;
    return Math.max(0, capacity - reserved);
  }

  /** Marks seats as taken right away (e.g. from a 409 SEAT_TAKEN) until the next load. */
  markOccupied(seats: Seat[]): void {
    const fresh = seats.filter((s) => !this.isOccupied(s));
    if (fresh.length)
      this.data.update((d) => (d ? { ...d, occupiedSeats: [...d.occupiedSeats, ...fresh] } : d));
  }

  isOccupied(seat: Seat): boolean {
    return this.occupied().has(seatKey(seat));
  }

  seatLabel(seat: Seat): string {
    return seatLabel(seat, this.halls());
  }
}

function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i + 1);
}
