import { Component, computed, inject, input } from '@angular/core';
import { ApiService } from '../core/api.service';
import { money, typeLabel } from '../core/format';
import { InventoryStore } from '../core/inventory.store';
import { Order } from '../core/models';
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
      <main id="main" class="container section"><div class="empty">{{ result().failed || !ready() ? 'Die Reservierung konnte gerade nicht geladen werden.' : 'Diese Reservierung wurde nicht gefunden.' }}<br><a href="#tickets" class="text-link">Zur Ticketbuchung</a></div></main>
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
                @case ('email') {Wir haben dir eine E-Mail an <strong>{{ o.email }}</strong> geschickt. Klicke darin auf „Ja, Reservierung verbindlich bestätigen“ – danach bekommst du deine Rechnung.@if (o.type === 'seated') { Deine Sitzplätze bleiben bis dahin kurz für dich reserviert.}}
                @case ('paid') {Deine Zahlung ist eingegangen. Deine Eintrittskarten haben wir an <strong>{{ o.email }}</strong> geschickt – du findest sie auch hier.}
                @case ('cancelled') {Diese Reservierung ist storniert. Ihre Plätze wurden wieder freigegeben.}
                @default {Deine Rechnung mit den Überweisungsdaten haben wir an <strong>{{ o.email }}</strong> geschickt. Sobald deine Zahlung eingegangen ist, bekommst du deine Eintrittskarten.}
              }
            </p>
            @if (o.status === 'email') {
              <div class="notice"><svg ballIcon="mail"></svg> Keine E-Mail bekommen? Schau im Spam-Ordner nach.</div>
            }
            @if (o.status === 'paid' && o.printed) {
              <div class="notice green"><svg ballIcon="ticket"></svg> Deine gedruckten Ballkarten kannst du bei unserem Ticketverkauf abholen. Bitte nenne dort deine Bestellnummer <strong>{{ o.id }}</strong>.</div>
            }
            @if (o.status === 'paid' && o.tickets?.length) {
              <div class="email-preview"><h3>Deine Eintrittskarten.</h3><p>Zeig beim Einlass einfach den QR-Code vor. Jeder Code gilt für genau eine Person.</p>
                @for (t of o.tickets; track t.id; let i = $index) {
                  <dl class="review-list"><dt>Ticket {{ i + 1 }} von {{ o.tickets!.length }}</dt><dd>{{ typeLabel(o.type) }}@if (t.seatLabel) { · {{ t.seatLabel }}}</dd><dt>Ticket-ID</dt><dd><strong>{{ t.id }}</strong></dd><dt>QR-Code</dt><dd><img [src]="api.ticketQrUrl(o.id, t.id)" width="140" height="140" [alt]="'QR-Code ' + t.id"></dd></dl>
                }
              </div>
            }
            @if (o.status === 'payment' && o.payment; as p) {
              <div class="email-preview"><h3>Überweisung.</h3>
                <dl class="review-list"><dt>Empfänger</dt><dd>{{ p.recipient }}</dd><dt>IBAN</dt><dd>{{ p.iban }}</dd><dt>BIC</dt><dd>{{ p.bic }}</dd><dt>Betrag</dt><dd>{{ money(p.amount) }}</dd><dt>Verwendungszweck</dt><dd><strong>{{ p.purpose }}</strong></dd><dt>GiroCode</dt><dd><img [src]="api.paymentQrUrl(o.id)" width="180" height="180" alt="GiroCode (Zahlungs-QR-Code) für diese Überweisung" style="display:block;background:#fff"><small>Alle Überweisungsdaten sind schon ausgefüllt.</small><p style="margin:8px 0 0;font-weight:bold;color:var(--primary)">Hinweis: Bitte scanne diesen QR-Code direkt über den QR-Scanner in deiner Banking-App (z.&nbsp;B. George, Mein ELBA, Bank Austria) – nicht mit der normalen Handykamera.</p></dd></dl>
                <div class="notice"><svg ballIcon="wallet"></svg> Den Gesamtbetrag von <strong>{{ money(o.amount) }}</strong>@if (o.printed) { (inkl. {{ money(o.printFee) }} für gedruckte Ballkarten)} kannst du per Überweisung/GiroCode oder bar bei unserem Ticketverkauf bezahlen. Bei Barzahlung bitte die Bestellnummer {{ o.id }} nennen.</div>
                <div class="notice">Bitte gib im Verwendungszweck unbedingt deinen vollständigen Namen und deine Bestellnummer an: <strong>{{ p.purpose }}</strong>. Nur so können wir deine Zahlung zuordnen.</div>
              </div>
            }
            <a class="button light" style="margin-top:22px" href="#account">Meine Tickets ansehen</a>
          </section>
          <aside class="summary">
            <span class="eyebrow">Deine Reservierung</span>
            <h2>{{ o.id }}</h2>
            <div class="summary-row"><span>{{ o.qty }} × {{ typeLabel(o.type) }}</span><span>{{ money(o.amount - o.printFee) }}</span></div>
            @for (s of o.seats; track $index) {
              <div class="summary-row"><span>{{ inventory.seatLabel(s) }}</span></div>
            }
            @if (o.printed) {
              <div class="summary-row"><span>{{ o.qty }} × gedruckte Ballkarte</span><span>{{ money(o.printFee) }}</span></div>
            }
            <div class="summary-row"><span>Ticketausgabe</span><span>{{ o.printed ? 'Digital + gedruckt' : 'Nur digital' }}</span></div>
            <div class="summary-total"><span>Gesamt</span><strong>{{ money(o.amount) }}</strong></div>
            <p>Bestellnummer {{ o.id }} · Bitte bei Fragen angeben.</p>
          </aside>
        </div>
      </main>
    }
    <ball-footer />
  `,
})
export class OrderPage {
  readonly api = inject(ApiService);
  readonly inventory = inject(InventoryStore);

  /** Route-resolved. */
  readonly result = input.required<OrderResult>();
  readonly order = computed(() => this.result().order);
  readonly ready = computed(() => this.inventory.data() !== null);
  readonly headline = computed(() => {
    const status = this.order()?.status;
    return status === 'email'
      ? 'Ab in dein Postfach.'
      : status === 'paid'
        ? 'Dein Platz ist gesichert.'
        : status === 'cancelled'
          ? 'Reservierung storniert.'
          : 'Reservierung bestätigt.';
  });
  readonly money = money;
  readonly typeLabel = typeLabel;
}
