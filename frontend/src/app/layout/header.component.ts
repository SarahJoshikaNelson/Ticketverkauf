import { Component, inject, input, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ModalService } from '../core/modal.service';
import { SessionService } from '../core/session.service';
import { BrandComponent } from './brand.component';
import { IconDirective } from './icon.directive';

/**
 * Navbar. Logged out: "Login" (opens the choice guest account | HTL account). Logged in (either):
 * the name, which leads to "Meine Tickets", plus "Logout". "Admin-Panel" only for HTL accounts the
 * backend reports as admin.
 */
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
          <a href="#tickets" [class.active]="active() === 'tickets'">Tickets &amp; Sitzplätze</a>
          <a href="#gallery" [class.active]="active() === 'gallery'">Rückblick</a>
          <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer"
            >Unsere HTL</a
          >
          @if (auth.isAdmin()) {
            <a href="#admin" [class.active]="active() === 'admin'">Admin-Panel</a>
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
            <svg ballIcon="menu"></svg>
          </button>
        </div>
        <nav
          id="mobile-menu"
          class="mobile-menu"
          aria-label="Mobile Navigation"
          [hidden]="!menuOpen()"
        >
          <a href="#home">Der Ball</a>
          <a href="#tickets">Tickets &amp; Sitzplätze</a>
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
