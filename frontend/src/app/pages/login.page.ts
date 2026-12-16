import { Component, input } from '@angular/core';
import { User } from '../core/models';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';

export interface LoginResult {
  user: User | null;
  /** Error message when the link was invalid, already used or could not be checked. */
  error: string;
}

/** Target of the login link from the e-mail (`#login/<token>`); the route resolver signs in. */
@Component({
  selector: 'ball-login-page',
  imports: [HeaderComponent, FooterComponent, IconDirective],
  host: { style: 'display: contents' },
  template: `
    <ball-header />
    <main id="main" class="container section">
      @if (result().user; as user) {
        <section class="panel status-card">
          <div class="success-icon"><svg ballIcon="check"></svg></div>
          <h1 style="margin-top:17px">Du bist angemeldet.</h1>
          <p class="small muted">Willkommen, {{ user.name }} ({{ user.email }}). Hast du die Buchung in einem anderen Tab begonnen, geht es dort automatisch weiter – du kannst diesen Tab schließen.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:22px"><a class="button" href="#tickets">Tickets auswählen</a><a class="button light" href="#account">Meine Tickets</a></div>
        </section>
      } @else {
        <div class="empty">{{ result().error }}<br><a href="#account" class="text-link">Neuen Anmeldelink anfordern</a></div>
      }
    </main>
    <ball-footer />
  `,
})
export class LoginPage {
  /** Route-resolved. */
  readonly result = input.required<LoginResult>();
}
