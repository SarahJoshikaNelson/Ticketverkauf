import { Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ModalService } from '../core/modal.service';
import { SessionService } from '../core/session.service';
import { BrandComponent } from './brand.component';
import { IconDirective } from './icon.directive';

@Component({
  selector: 'ball-header',
  imports: [BrandComponent, IconDirective],
  host: {
    style: 'display: contents',
    '(document:keydown.escape)': 'menuOpen.set(false)',
  },
  styles: `
    .mobile-menu, .menu-backdrop { display: none; }
    @media (max-width: 650px) {
      .menu-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 1;
        background: rgb(25 8 12 / 30%);
        -webkit-backdrop-filter: blur(8px);
        backdrop-filter: blur(8px);
        opacity: 0;
        visibility: hidden;
        transition: opacity .28s ease, visibility .28s;
      }
      .menu-backdrop.open { opacity: 1; visibility: visible; }
      .mobile-menu {
        display: flex;
        position: fixed;
        inset: 0;
        z-index: 2;
        width: 100%;
        height: 100dvh;
        background: var(--primary);
        border: 0;
        padding: max(24px, env(safe-area-inset-top)) max(24px, env(safe-area-inset-right)) max(28px, env(safe-area-inset-bottom)) max(24px, env(safe-area-inset-left));
        gap: 8px;
        overflow-y: auto;
        overscroll-behavior: contain;
        transform: translateX(100%);
        visibility: hidden;
        transition: transform .28s cubic-bezier(.22, 1, .36, 1), visibility .28s;
      }
      .mobile-menu.open { transform: translateX(0); visibility: visible; }
      .mobile-menu-heading { display: flex; align-items: center; justify-content: space-between; padding-bottom: 28px; margin-bottom: 20px; border-bottom: 1px solid #f9e07666; }
      .mobile-menu-title { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .mobile-menu-title strong { font: 400 1.5rem/.95 var(--accent); letter-spacing: -.025em; color: var(--yellow); }
      .mobile-menu-title span { font: 400 .875rem/1.1 var(--display); letter-spacing: -.025em; }
      .mobile-menu-close { flex-shrink: 0; align-self: center; }
      .mobile-menu-close { display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid #ffffff40; background: transparent; color: inherit; border-radius: 6px; }
      .mobile-menu a { padding: 16px 0; font-size: 1.2rem; border-bottom: 1px solid #ffffff23; }
    }
    @media (prefers-reduced-motion: reduce) {
      .mobile-menu, .menu-backdrop { transition: none; }
    }
  `,
  template: `
    <header class="site-header">
      <div class="container header-inner">
        <a ballBrand></a>
        <nav class="desktop-nav" aria-label="Hauptnavigation">
          <a href="#home" [class.active]="active() === 'home'">Ball 2027</a>
          <a href="#tickets" [class.active]="active() === 'tickets'">Tickets &amp; Sitzplätze</a>
          <a href="#gallery" [class.active]="active() === 'gallery'">Rückblick</a>
          <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Unsere HTL</a>
        </nav>
        <div class="header-actions">
          <button class="login-link" (click)="account()" [attr.aria-label]="user() ? 'Mein Konto' : 'Als Schüler anmelden'">
            <svg ballIcon="user"></svg><span>{{ user() ? 'Mein Konto' : 'Anmelden' }}</span>
          </button>
          <a class="button yellow" href="#tickets"><svg ballIcon="ticket"></svg>&ngsp;<span class="header-ticket-full">Tickets sichern</span><span class="header-ticket-short">Tickets</span></a>
          <button class="menu-button" (click)="menuOpen.set(!menuOpen())" [attr.aria-label]="menuOpen() ? 'Menü schließen' : 'Menü öffnen'" aria-controls="mobile-menu" [attr.aria-expanded]="menuOpen()">
            <svg [ballIcon]="menuOpen() ? 'close' : 'menu'"></svg>
          </button>
        </div>
        <div class="menu-backdrop" [class.open]="menuOpen()" (click)="menuOpen.set(false)" aria-hidden="true"></div>
        <nav id="mobile-menu" class="mobile-menu" [class.open]="menuOpen()" aria-label="Mobile Navigation" [attr.inert]="menuOpen() ? null : ''" (click)="menuOpen.set(false)">
          <div class="mobile-menu-heading"><div class="mobile-menu-title"><strong>CARS</strong><span>5 Jahre auf der Überholspur</span></div><button class="mobile-menu-close" aria-label="Menü schließen" (click)="menuOpen.set(false)"><svg ballIcon="close"></svg></button></div>
          <a href="#home">Ball 2027</a>
          <a href="#tickets">Tickets &amp; Sitzplätze</a>
          <a href="#gallery">Rückblick</a>
          <a href="#account">Meine Tickets</a>
          <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Unsere HTL</a>
        </nav>
      </div>
    </header>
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
