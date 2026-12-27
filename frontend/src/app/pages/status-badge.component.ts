import { Component, computed, input } from '@angular/core';
import { freeText, isFree, statusText } from '../core/format';
import { OrderStatus, PaymentMethod } from '../core/models';

/**
 * `<span ballStatusBadge [status]="…">` → `<span class="badge paid">Bezahlt</span>`. With
 * `[method]`, a paid order without money (committee / gratis link) reads "Gratis · Komitee".
 */
@Component({
  selector: 'span[ballStatusBadge]',
  host: { class: 'badge', '[class]': 'status()', '[class.free]': 'free()' },
  template: `{{ free() ? freeText(method()) : text[status()] }}`,
})
export class StatusBadgeComponent {
  readonly status = input.required<OrderStatus>();
  readonly method = input<PaymentMethod | null | undefined>(null);
  readonly free = computed(() => isFree({ status: this.status(), paymentMethod: this.method() }));
  readonly text = statusText;
  readonly freeText = freeText;
}
