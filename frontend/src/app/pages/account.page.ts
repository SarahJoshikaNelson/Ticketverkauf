import { Component, computed, inject, input } from '@angular/core';
import { dateOnly, money, typeLabel } from '../core/format';
import { InventoryStore } from '../core/inventory.store';
import { ModalService } from '../core/modal.service';
import { Order } from '../core/models';
import { SessionService } from '../core/session.service';
import { BookingStore } from '../core/booking.store';
import { ToastService } from '../core/toast.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { StatusBadgeComponent } from './status-badge.component';

@Component({
  selector: 'ball-account-page',
  imports: [HeaderComponent, FooterComponent, IconDirective, StatusBadgeComponent],
  host: { style: 'display: contents' },
  template: `
    <ball-header active="account" />
    <main class="container" id="main">
      <div class="page-head">
        <span class="eyebrow">Deine persönliche Startaufstellung</span>
        <h1>{{ user() ? 'Hallo, ' + user()!.name.split(' ')[0] + '.' : 'Deine Tickets.' }}</h1>
        <p>{{ user() ? 'Schülerkonto · ' + user()!.email : 'Hier findest du die Buchungen, die du in diesem Browser gemacht hast. Ein Account ist für Gastbuchungen nicht nötig.' }}</p>
        @if (user()) {
          <button class="text-link" (click)="logout()">Abmelden</button>
        } @else {
          <button class="text-link" (click)="modal.openLogin()">Mit Schul-E-Mail anmelden</button>
        }
      </div>
      <div class="orders-list">
        @if (orders() === null || !ready()) {
          <div class="empty"><svg ballIcon="ticket"></svg><p>Deine Tickets konnten gerade nicht geladen werden.<br>Bitte versuche es in einem Moment erneut.</p><a class="button" href="#tickets">Tickets auswählen</a></div>
        } @else {
          @for (o of visible(); track o.id) {
            <article class="order-card">
              <div>
                <span ballStatusBadge [status]="o.status"></span>
                <h2>{{ o.qty }} × {{ typeLabel(o.type) }}</h2>@if (o.printed) {<p>inkl. gedruckter Ballkarten zum Abholen</p>}
                <p>{{ o.id }} · {{ o.name }}<br>{{ o.email }}</p>
                @if (o.paymentDueAt) {<p class="small"><strong>Zahlungsfrist: bis {{ dateOnly(o.paymentDueAt) }}</strong> – danach wird die Reservierung automatisch storniert.</p>}
                @if (o.seats.length) {
                  <p class="muted">@for (label of inventory.seatLabels(o.seats); track $index) {@if (!$first) {<br>}{{ label }}}</p>
                }
              </div>
              <div><p><strong>{{ money(o.amount) }}</strong></p><a class="button compact" [class.light]="o.status !== 'email'" [attr.href]="'#order/' + o.id">{{ o.status === 'email' ? 'E-Mail bestätigen' : 'Details ansehen' }}</a></div>
            </article>
          } @empty {
            <div class="empty"><svg ballIcon="ticket"></svg><p>Dein Abend wartet noch auf dich.<br>Du hast hier noch keine Tickets reserviert.</p><a class="button" href="#tickets">Tickets auswählen</a></div>
          }
        }
      </div>
    </main>
    <ball-footer />
  `,
})
export class AccountPage {
  readonly inventory = inject(InventoryStore);
  readonly modal = inject(ModalService);
  readonly dateOnly = dateOnly;
  private readonly session = inject(SessionService);
  private readonly booking = inject(BookingStore);
  private readonly toast = inject(ToastService);
  readonly user = this.session.user;

  /** Route-resolved: this browser's orders, or null if loading failed. */
  readonly orders = input.required<Order[] | null>();
  readonly ready = computed(() => this.inventory.data() !== null);
  /** As in the prototype: guest bookings plus the logged-in student's own bookings, newest first. */
  readonly visible = computed(() => {
    const user = this.user();
    return (this.orders() ?? [])
      .filter((o) => !user || o.mode === 'guest' || o.email === user.email)
      .slice()
      .reverse();
  });
  readonly money = money;
  readonly typeLabel = typeLabel;

  logout(): void {
    this.session.setUser(null);
    this.booking.logout();
    this.toast.show('Du bist abgemeldet.');
  }
}
