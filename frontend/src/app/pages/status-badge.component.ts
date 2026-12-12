import { Component, input } from '@angular/core';
import { statusText } from '../core/format';
import { OrderStatus } from '../core/models';

/** `<span ballStatusBadge [status]="…">` → `<span class="badge paid">Bezahlt</span>`. */
@Component({
  selector: 'span[ballStatusBadge]',
  host: { class: 'badge', '[class]': 'status()' },
  template: `{{ text[status()] }}`,
})
export class StatusBadgeComponent {
  readonly status = input.required<OrderStatus>();
  readonly text = statusText;
}
