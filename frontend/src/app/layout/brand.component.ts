import { Component } from '@angular/core';

@Component({
  selector: 'a[ballBrand]',
  host: { class: 'brand', href: '#home', 'aria-label': 'HTL Leonding Maturaball Startseite' },
  template: `<span class="flag" aria-hidden="true">@for (i of cells; track i) {<i></i>}</span><span><strong>HTL LEONDING</strong><small>DER MATURABALL</small></span>`,
})
export class BrandComponent {
  readonly cells = Array.from({ length: 16 }, (_, i) => i);
}
