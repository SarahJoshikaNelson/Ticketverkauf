import { Component, inject } from '@angular/core';
import { ModalService } from '../core/modal.service';
import { BrandComponent } from './brand.component';

@Component({
  selector: 'ball-footer',
  imports: [BrandComponent],
  host: { style: 'display: contents' },
  template: `
    <footer class="footer">
      <div class="container">
        <div class="footer-top">
          <a ballBrand></a>
          <div class="footer-links">
            <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Schulhomepage</a>
            <button (click)="modal.openInbox()">Demo-Postfach</button>
            <a href="#admin">Admin-Demo</a>
            <button (click)="modal.open({ kind: 'legal', tab: 'privacy' })">Datenschutz</button>
            <button (click)="modal.open({ kind: 'legal', tab: 'imprint' })">Impressum &amp; Bildrechte</button>
          </div>
        </div>
        <div class="footer-bottom">
          <span>Mit Vorfreude gestaltet. Für die Zielgerade unseres Jahrgangs.</span>
          <span>© {{ year }} · HTL Leonding Maturaball · Design-Prototyp</span>
        </div>
      </div>
    </footer>
  `,
})
export class FooterComponent {
  readonly modal = inject(ModalService);
  readonly year = new Date().getFullYear();
}
