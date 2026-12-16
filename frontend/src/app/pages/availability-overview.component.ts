import { Component, computed, inject } from '@angular/core';
import { count } from '../core/format';
import { InventoryStore } from '../core/inventory.store';

/**
 * Quiet total-availability line under the booking page heading. The per-category counts live on
 * the choice cards right below, so this only shows the total plus a coloured status dot.
 */
@Component({
  selector: 'ball-availability-overview',
  host: { style: 'display: contents' },
  template: `
    <div
      class="availability-status"
      id="ticket-verfuegbarkeit"
      role="status"
      [attr.data-level]="level()"
    >
      <span class="availability-dot" aria-hidden="true"></span>
      @if (total() === 0) {
        <span>Alle Tickets sind vergeben</span>
      } @else {
        <span
          >Noch <strong>{{ totalText() }}</strong>
          {{ total() === 1 ? 'Ticket' : 'Tickets' }} verfügbar</span
        >
      }
    </div>
  `,
})
export class AvailabilityOverviewComponent {
  private readonly inventory = inject(InventoryStore);
  readonly total = computed(
    () => this.inventory.remaining('standing') + this.inventory.remaining('seated'),
  );
  readonly totalText = computed(() => count(this.total()));
  /** `open` > 10 % left, `low` ≤ 10 %, `none` sold out. */
  readonly level = computed(() => {
    const capacity =
      (this.inventory.data()?.standingCapacity ?? 0) + this.inventory.seatedCapacity();
    const total = this.total();
    return total === 0 ? 'none' : total <= capacity * 0.1 ? 'low' : 'open';
  });
}
