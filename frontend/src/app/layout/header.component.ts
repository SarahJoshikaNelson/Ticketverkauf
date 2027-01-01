import { Component, inject, input, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ModalService } from '../core/modal.service';
import { SessionService } from '../core/session.service';
import { BrandComponent } from './brand.component';
import { IconDirective } from './icon.directive';

/**
 * Navbar. Logged out: "Login" (opens the choice guest account | HTL account). Logged in (either):
 * the name, which leads to "Meine Tickets", plus "Logout". "Admin-Panel" and "Scanner" only for HTL
 * accounts the backend reports as admin or door staff.
 */
@Component({
  selector: 'ball-header',
  imports: [BrandComponent, IconDirective],
  host: {
    style: 'display: contents',
    '(document:keydown.escape)': 'menuOpen.set(false)',
  },
  styles: `
    .mobile-menu,
    .menu-backdrop {
      display: none;
    }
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
        transition:
          opacity 0.28s ease,
          visibility 0.28s;
      }
      .menu-backdrop.open {
        opacity: 1;
        visibility: visible;
      }
      .mobile-menu {
        display: flex;
        position: fixed;
        inset: 0;
        z-index: 2;
        width: 100%;
        height: 100dvh;
        background: var(--primary);
        border: 0;
        padding: max(24px, env(safe-area-inset-top)) max(24px, env(safe-area-inset-right))
          max(28px, env(safe-area-inset-bottom)) max(24px, env(safe-area-inset-left));
        gap: 8px;
        overflow-y: auto;
        overscroll-behavior: contain;
        transform: translateX(100%);
        visibility: hidden;
        transition:
          transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
          visibility 0.28s;
      }
      .mobile-menu.open {
        transform: translateX(0);
        visibility: visible;
      }
      .mobile-menu-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 28px;
        margin-bottom: 20px;
        border-bottom: 1px solid #f9e07666;
      }
      .mobile-menu-title {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .mobile-menu-title strong {
        font: 400 1.5rem/0.95 var(--accent);
        letter-spacing: -0.025em;
        color: var(--yellow);
      }
      .mobile-menu-title span {
        font: 400 0.875rem/1.1 var(--display);
        letter-spacing: -0.025em;
      }
      .mobile-menu-close {
        flex-shrink: 0;
        align-self: center;
      }
      .mobile-menu-close {
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        border: 1px solid #ffffff40;
        background: transparent;
        color: inherit;
        border-radius: 6px;
      }
      .mobile-menu a {
        padding: 16px 0;
        font-size: 1.2rem;
        border-bottom: 1px solid #ffffff23;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .mobile-menu,
      .menu-backdrop {
        transition: none;
      }
    }
  `,
  template: `
    <header class="site-header">
      <div class="container header-inner">
        <a ballBrand></a>
        <nav class="desktop-nav" aria-label="Hauptnavigation">
          <a href="#home" [class.active]="active() === 'home'">Ball 2027</a>
          <a href="#tickets" [class.active]="active() === 'tickets'">Tickets &amp; Sitzplätze</a>
          <a href="#vorball" [class.active]="active() === 'vorball'">Vorball</a>
          <a href="#gallery" [class.active]="active() === 'gallery'">Rückblick</a>
          <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer"
            >Unsere HTL</a
          >
          @if (auth.isAdmin()) {
            <a href="#admin" [class.active]="active() === 'admin'">Admin-Panel</a>
          }
          @if (auth.isScanner()) {
            <a href="#scanner" [class.active]="active() === 'scanner'">Scanner</a>
          }
        </nav>
        <div class="header-actions">
          @if (user(); as u) {
            <a
              class="login-link header-user"
              href="#meine-tickets"
              [attr.title]="u.email"
              [attr.aria-label]="u.name + ' – Meine Tickets'"
              ><svg ballIcon="user"></svg><span>{{ u.name || u.email }}</span></a
            >
            <button class="login-link" (click)="auth.logout()" aria-label="Logout">
              <svg ballIcon="logout"></svg><span>Logout</span>
            </button>
          } @else {
            <button class="login-link" (click)="login()" aria-label="Login">
              <svg ballIcon="user"></svg><span>Login</span>
            </button>
          }
          <a class="button yellow" href="#tickets"
            ><svg ballIcon="ticket"></svg>&ngsp;<span class="header-ticket-full"
              >Tickets sichern</span
            ><span class="header-ticket-short">Tickets</span></a
          >
          <button
            class="menu-button"
            (click)="menuOpen.set(!menuOpen())"
            [attr.aria-label]="menuOpen() ? 'Menü schließen' : 'Menü öffnen'"
            aria-controls="mobile-menu"
            [attr.aria-expanded]="menuOpen()"
          >
            <svg [ballIcon]="menuOpen() ? 'close' : 'menu'"></svg>
          </button>
        </div>
        <div
          class="menu-backdrop"
          [class.open]="menuOpen()"
          (click)="menuOpen.set(false)"
          aria-hidden="true"
        ></div>
        <nav
          id="mobile-menu"
          class="mobile-menu"
          [class.open]="menuOpen()"
          aria-label="Mobile Navigation"
          [attr.inert]="menuOpen() ? null : ''"
          (click)="menuOpen.set(false)"
        >
          <div class="mobile-menu-heading">
            <div class="mobile-menu-title">
              <strong>CARS</strong><span>5 Jahre auf der Überholspur</span>
            </div>
            <button
              class="mobile-menu-close"
              aria-label="Menü schließen"
              (click)="menuOpen.set(false)"
            >
              <svg ballIcon="close"></svg>
            </button>
          </div>
          <a href="#home">Ball 2027</a>
          <a href="#tickets">Tickets &amp; Sitzplätze</a>
          <a href="#vorball">Vorball · 27.02. Empire</a>
          <a href="#gallery">Rückblick</a>
          @if (user()) {
            <a href="#meine-tickets">Meine Tickets</a>
          }
          <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer"
            >Unsere HTL</a
          >
          @if (auth.isAdmin()) {
            <a href="#admin">Admin-Panel</a>
          }
          @if (auth.isScanner()) {
            <a href="#scanner">Scanner</a>
          }
          @if (user(); as u) {
            <span class="mobile-user">Angemeldet als {{ u.name }} · {{ u.email }}</span>
            <button class="mobile-action" (click)="auth.logout()">Logout</button>
          } @else {
            <button class="mobile-action" (click)="login()">Login</button>
          }
        </nav>
      </div>
    </header>
  `,
})
export class HeaderComponent {
  readonly user = inject(SessionService).user;
  readonly auth = inject(AuthService);
  private readonly modal = inject(ModalService);
  readonly active = input<string>('home');
  readonly menuOpen = signal(false);

  /** Opens the login choice: guest account (left) or HTL account (right). */
  login(): void {
    this.menuOpen.set(false);
    this.modal.openLogin('account');
  }
}
