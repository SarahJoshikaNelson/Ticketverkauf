import { Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ModalService } from '../core/modal.service';
import { SessionService } from '../core/session.service';
import { BrandComponent } from './brand.component';
import { IconDirective } from './icon.directive';

@Component({
  selector: 'ball-header',
  imports: [BrandComponent, IconDirective],
  host: { style: 'display: contents' },
  template: `
    <header class="site-header">
      <div class="container header-inner">
        <a ballBrand></a>
        <nav class="desktop-nav" aria-label="Hauptnavigation">
          <a href="#home" [class.active]="active() === 'home'">Der Ball</a>
          <a href="#tickets" [class.active]="active() === 'tickets'">Tickets &amp; Plätze</a>
          <a href="#gallery" [class.active]="active() === 'gallery'">Rückblick</a>
          <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Unsere HTL</a>
        </nav>
        <div class="header-actions">
          <button class="login-link" (click)="account()" [attr.aria-label]="user() ? 'Mein Konto' : 'Als Schüler anmelden'">
            <svg ballIcon="user"></svg><span>{{ user() ? 'Mein Konto' : 'Anmelden' }}</span>
          </button>
          <a class="button yellow" href="#tickets"><svg ballIcon="ticket"></svg>&ngsp;<span class="header-ticket-full">Tickets sichern</span><span class="header-ticket-short">Tickets</span></a>
          <button class="menu-button" (click)="menuOpen.set(!menuOpen())" [attr.aria-label]="menuOpen() ? 'Menü schließen' : 'Menü öffnen'" aria-controls="mobile-menu" [attr.aria-expanded]="menuOpen()">
            <svg ballIcon="menu"></svg>
          </button>
        </div>
        <nav id="mobile-menu" class="mobile-menu" aria-label="Mobile Navigation" [hidden]="!menuOpen()">
          <a href="#home">Der Ball</a>
          <a href="#tickets">Tickets &amp; Plätze</a>
          <a href="#gallery">Rückblick</a>
          <a href="#account">Meine Tickets</a>
          <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Unsere HTL</a>
        </nav>
      </div>
    </header>
    <div class="demo-ribbon">INTERAKTIVER PROTOTYP · Beispieldaten &amp; simulierte E-Mails · <a href="#admin">Admin-Demo ansehen</a></div>
  `,
})
export class HeaderComponent {
  private readonly router = inject(Router);
  private readonly modal = inject(ModalService);
  readonly user = inject(SessionService).user;
  readonly active = input<string>('home');
  readonly menuOpen = signal(false);

  account(): void {
    if (this.user()) this.router.navigateByUrl('/account');
    else this.modal.openLogin();
  }
}
