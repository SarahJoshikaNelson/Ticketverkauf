import { Component, inject } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ConfigStore } from '../core/config.store';
import { ModalService } from '../core/modal.service';
import { BrandComponent } from './brand.component';

@Component({
  selector: 'ball-footer',
  imports: [BrandComponent],
  host: { style: 'display: contents' },
  template: `
    <footer class="footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <a ballBrand></a>
            <p>CARS – 5 Jahre auf der Überholspur. Der Maturaball der HTL Leonding · Im Palais · Termin folgt.</p>
            <p class="footer-support">Keine Bestätigungs-E-Mail bekommen? Bitte prüfe auch deinen Spam- bzw. Junk-Ordner. Fragen zu deiner Bestellung: <a [href]="'mailto:' + config.supportEmail()">{{ config.supportEmail() }}</a></p>
          </div>
          <nav aria-label="Ball & Tickets">
            <h2>Ball &amp; Tickets</h2>
            <ul class="footer-list">
              <li><a href="#tickets">Tickets &amp; Sitzplätze</a></li>
              <li><a href="#meine-tickets">Meine Tickets</a></li>
              <li><a href="#gallery">Rückblick</a></li>
            </ul>
          </nav>
          <nav aria-label="Rechtliches & Kontakt">
            <h2>Info &amp; Kontakt</h2>
            <ul class="footer-list">
              <li><a [href]="'mailto:' + config.supportEmail()">Support per E-Mail</a></li>
              <li><button (click)="modal.open({ kind: 'legal', tab: 'imprint' })">Impressum &amp; Kontakt</button></li>
              <li><button (click)="modal.open({ kind: 'legal', tab: 'privacy' })">Datenschutz</button></li>
              <li><a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Schulhomepage</a></li>
            </ul>
          </nav>
        </div>
        <div class="footer-bottom">
          <span>© {{ year }} · HTL Leonding Maturaball · Mit Vorfreude gestaltet.</span>
          @if (auth.isAdmin()) {
            <a class="footer-admin" href="#admin">Admin-Bereich</a>
          }
        </div>
      </div>
    </footer>
  `,
})
export class FooterComponent {
  readonly modal = inject(ModalService);
  readonly config = inject(ConfigStore);
  readonly auth = inject(AuthService);
  readonly year = new Date().getFullYear();
}
