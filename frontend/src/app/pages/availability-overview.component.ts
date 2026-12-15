import { Component, computed, inject } from '@angular/core';
import { InventoryStore } from '../core/inventory.store';
import { IconDirective } from '../layout/icon.directive';

@Component({
  selector: 'ball-availability-overview',
  imports: [IconDirective],
  host: { style: 'display: contents' },
  template: `
    <div class="availability-overview" id="ticket-verfuegbarkeit" role="status">
      <div class="availability-overview-title"><svg ballIcon="ticket"></svg><span>Noch <strong>{{ total() }}</strong> {{ total() === 1 ? 'Ticket' : 'Tickets' }} verfügbar</span></div>
      <div class="availability-overview-details">
        <span><b>{{ standing() }}</b> {{ standing() === 1 ? 'Standard-Ticket' : 'Standard-Tickets' }}</span>
        <span><b>{{ seated() }}</b> {{ seated() === 1 ? 'Sitzplatz-Ticket' : 'Sitzplatz-Tickets' }}</span>
        <small>Aktueller Bestand</small>
      </div>
    </div>
  `,
})
export class AvailabilityOverviewComponent {
  private readonly inventory = inject(InventoryStore);
  readonly standing = computed(() => this.inventory.remaining('standing'));
  readonly seated = computed(() => this.inventory.remaining('seated'));
  readonly total = computed(() => this.standing() + this.seated());
}
