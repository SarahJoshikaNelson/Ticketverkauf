import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from '../core/api.service';
import { money, typeLabel } from '../core/format';
import { InventoryStore } from '../core/inventory.store';
import { Order } from '../core/models';
import { ToastService } from '../core/toast.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { StatusBadgeComponent } from './status-badge.component';

export interface OrderResult {
  order: Order | null;
  failed: boolean;
}

@Component({
  selector: 'ball-order-page',
  imports: [HeaderComponent, FooterComponent, IconDirective, StatusBadgeComponent],
  host: { style: 'display: contents' },
  template: `
    <ball-header active="tickets" />
    @let o = order();
    @if (!o || !ready()) {
      <main id="main" class="container section"><div class="empty">{{ result().failed || !ready() ? 'Die Reservierung konnte gerade nicht geladen werden.' : 'Diese Demo-Reservierung wurde nicht gefunden.' }}<br><a href="#tickets" class="text-link">Zur Ticketbuchung</a></div></main>
    } @else {
      <main id="main" class="container">
        <div class="page-head"></div>
        <div class="booking-layout">
          <section class="panel status-card">
            <div class="success-icon"><svg [ballIcon]="o.status === 'email' ? 'mail' : o.status === 'paid' ? 'ticket' : 'check'"></svg></div>
            <span ballStatusBadge [status]="o.status"></span>
            <h1 style="margin-top:17px">{{ headline() }}</h1>
            <p class="small muted">
              @switch (o.status) {
                @case ('email') {Wir haben eine Demo-Bestätigung für <strong>{{ o.email }}</strong> vorbereitet. Bestätige sie unten, um deine Zahlungsinformationen zu erhalten.}
                @case ('paid') {Die Demo-Zahlung ist als eingegangen markiert. Dein Ticket ist jetzt im Status „Bezahlt“.}
                @case ('cancelled') {Deine Plätze sind in der Demo wieder freigegeben.}
                @default {Die zweite Demo-E-Mail mit deinen Zahlungsinformationen findest du unten.}
              }
            </p>
            @if (o.status === 'email') {
              <div class="email-preview"><div class="mail-meta">DEMO-E-MAIL · An: {{ o.email }}<br>Betreff: Bestätige deine E-Mail · {{ o.id }}</div><h3>Ein letzter Klick vor der Zielgeraden.</h3><p>Hallo {{ o.name }}, bestätige bitte deine E-Mail-Adresse für deine Reservierung von {{ o.qty }} {{ o.type === 'seated' ? 'Sitzplatz-Tickets' : 'Standard-Tickets' }}.</p><button class="button" (click)="verify(o.id)" [disabled]="busy()">E-Mail in der Demo bestätigen</button><p class="small" style="margin-top:15px">Dieser Knopf simuliert den persönlichen Bestätigungslink aus einer E-Mail.</p></div>
            } @else if (o.status !== 'cancelled') {
              <div class="email-preview"><div class="mail-meta">DEMO-E-MAIL · An: {{ o.email }}<br>Betreff: Deine Zahlungsinformationen · {{ o.id }}</div><h3>Deine E-Mail ist bestätigt. Du bist fast dabei.</h3><p>Hallo {{ o.name }}, deine Reservierung ist eingegangen. Für {{ o.qty }} {{ o.type === 'seated' ? 'Sitzplatz-Tickets' : 'Standard-Tickets' }} beträgt der Gesamtbetrag <strong>{{ money(o.amount) }}</strong>.</p><dl class="review-list"><dt>Zahlungsreferenz</dt><dd>{{ o.id }}</dd><dt>Empfänger</dt><dd>Maturaballkomitee · Demo</dd><dt>IBAN</dt><dd>Wird vom Finanzteam hinterlegt</dd></dl><div class="notice">Keine Überweisung vornehmen. Im Prototyp werden weder eine echte Bankverbindung noch ein Zahlungsauftrag verwendet. Nach verbuchter Zahlung wäre das Ticket gültig.</div></div>
            }
            <a class="button light" style="margin-top:22px" href="#account">Meine Tickets ansehen</a>
          </section>
          <aside class="summary">
            <span class="eyebrow">Deine Reservierung</span>
            <h2>{{ o.id }}</h2>
            <div class="summary-row"><span>{{ o.qty }} × {{ typeLabel(o.type) }}</span><span>{{ money(o.amount) }}</span></div>
            @for (s of o.seats; track $index) {
              <div class="summary-row"><span>{{ inventory.seatLabel(s) }}</span></div>
            }
            <div class="summary-total"><span>Gesamt</span><strong>{{ money(o.amount) }}</strong></div>
            <p>Demo-Buchung · Nur in diesem Browser gespeichert.</p>
          </aside>
        </div>
      </main>
    }
    <ball-footer />
  `,
})
export class OrderPage {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  readonly inventory = inject(InventoryStore);

  /** Route-resolved. */
  readonly result = input.required<OrderResult>();
  readonly order = linkedSignal(() => this.result().order);
  readonly ready = computed(() => this.inventory.data() !== null);
  readonly busy = signal(false);
  readonly headline = computed(() => {
    const status = this.order()?.status;
    return status === 'email'
      ? 'Ab in dein Postfach.'
      : status === 'paid'
        ? 'Dein Platz ist gesichert.'
        : status === 'cancelled'
          ? 'Reservierung storniert.'
          : 'E-Mail bestätigt.';
  });
  readonly money = money;
  readonly typeLabel = typeLabel;

  /** Simulates the confirmation link from the verification e-mail. */
  async verify(id: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      this.order.set(await this.api.verifyOrder(id));
      this.toast.show('E-Mail bestätigt. Die Zahlungsinformationen sind im Demo-Postfach.');
    } catch (err) {
      const e = ApiError.from(err);
      if (e.status === 0) {
        this.toast.show(NETWORK_ERROR_MESSAGE);
      } else {
        this.toast.show(e.code === 'RESERVATION_EXPIRED' ? e.message : 'Diese Reservierung wurde bereits bearbeitet.');
        this.order.set(await this.api.order(id).catch(() => this.order()));
      }
    } finally {
      this.busy.set(false);
    }
  }
}
