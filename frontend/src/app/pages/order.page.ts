import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { ApiService } from '../core/api.service';
import { ConfigStore } from '../core/config.store';
import { dateOnly, isFree, money, seatsByTable, tableGroups, typeLabel } from '../core/format';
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
      <main id="main" class="container section"><div class="empty">{{ result().failed || !ready() ? 'Die Reservierung konnte gerade nicht geladen werden.' : 'Diese Reservierung wurde nicht gefunden.' }}<br><a href="#tickets" class="text-link">Zur Ticketbuchung</a></div></main>
    } @else {
      <main id="main" class="container">
        <div class="page-head"></div>
        <div class="booking-layout">
          <section class="panel status-card">
            <div class="success-icon"><svg [ballIcon]="o.status === 'email' ? 'mail' : o.status === 'paid' ? 'ticket' : 'check'"></svg></div>
            <span ballStatusBadge [status]="o.status" [method]="o.paymentMethod"></span>
            <h1 style="margin-top:17px">{{ headline() }}</h1>
            <p class="small muted">
              @switch (o.status) {
                @case ('email') {Wir haben dir eine E-Mail an <strong>{{ o.email }}</strong> geschickt. Klicke darin auf „Ja, Reservierung verbindlich bestätigen“ – danach bekommst du deine Rechnung.@if (o.seatedQty > 0) { Deine Sitzplätze bleiben bis dahin kurz für dich reserviert.}}
                @case ('paid') {@if (isFree(o)) {Dein Komitee-Ticket ist gratis – du musst nichts bezahlen.} @else {Deine Zahlung ist eingegangen.} Deine Eintrittskarten haben wir an <strong>{{ o.email }}</strong> geschickt – du findest sie auch hier.}
                @case ('cancelled') {Diese Reservierung ist storniert. Ihre Plätze wurden wieder freigegeben.}
                @default {Deine Rechnung mit den Überweisungsdaten haben wir an <strong>{{ o.email }}</strong> geschickt. Sobald deine Zahlung eingegangen ist, bekommst du deine Eintrittskarten.}
              }
            </p>
            @if (o.status === 'email' || o.status === 'payment') {
              <div class="notice"><svg ballIcon="mail"></svg> Bitte prüfe auch deinen <strong>Spam- bzw. Junk-Ordner</strong>, falls die E-Mail nicht innerhalb weniger Minuten ankommt. Fragen? Schreib uns an <a class="text-link" [href]="'mailto:' + config.supportEmail()">{{ config.supportEmail() }}</a>.</div>
              @if (o.paymentDueAt) {
                <div class="notice"><svg ballIcon="calendar"></svg> <strong>Zahlungsfrist für Überweisungen: {{ config.deadlineDays() }} Tage ab Reservierung</strong> – bitte bis <strong>{{ dateOnly(o.paymentDueAt) }}</strong> bezahlen. Nicht rechtzeitig bezahlte Reservierungen werden automatisch storniert.</div>
              }
            }
            @if (o.status === 'paid' && o.printed) {
              <div class="notice green"><svg ballIcon="ticket"></svg> Deine gedruckten Ballkarten kannst du bei unserem Ticketverkauf abholen. Bitte nenne dort deine Bestellnummer <strong>{{ o.id }}</strong>.</div>
            }
            @if (o.status === 'paid' && o.tickets?.length) {
              <div class="email-preview"><h3>Deine Eintrittskarten.</h3><p>Zeig beim Einlass einfach den QR-Code vor. Jeder Code gilt für genau eine Person.</p>
                @for (t of o.tickets; track t.ticketNumber; let i = $index) {
                  <dl class="review-list"><dt>Ticket {{ i + 1 }} von {{ o.tickets!.length }}</dt><dd>{{ t.category === 'seated' ? 'Sitzplatzkarte (ohne Eintritt)' : typeLabel(t.category) }}@if (t.seatLabel) { · {{ t.seatLabel }}}</dd><dt>Ticket-Nr.</dt><dd><strong class="mono">{{ t.ticketNumber }}</strong></dd>@if (t.printedTicket) {<dt>Ballkarte</dt><dd>Inkl. gedruckter Ballkarte (Ticket-Nr. {{ t.ticketNumber }})</dd>}<dt>QR-Code</dt><dd><img [src]="api.ticketQrUrl(o.id, t.ticketNumber, o.accessToken)" width="140" height="140" [alt]="'QR-Code für Ticket ' + t.ticketNumber"></dd></dl>
                }
              </div>
            }
            @if (o.status === 'payment' && o.payment; as p) {
              <div class="email-preview"><h3>Überweisung.</h3>
                <dl class="review-list"><dt>Empfänger</dt><dd class="copy-row"><span>{{ p.recipient }}</span><button type="button" class="copy-btn" [class.done]="copied() === 'recipient'" (click)="copy('recipient', p.recipient)" aria-label="Empfänger kopieren">{{ copied() === 'recipient' ? 'Kopiert ✓' : 'Kopieren' }}</button></dd><dt>IBAN</dt><dd class="copy-row"><span class="mono">{{ ibanGroups(p.iban) }}</span><button type="button" class="copy-btn" [class.done]="copied() === 'iban'" (click)="copy('iban', p.iban)" aria-label="IBAN kopieren">{{ copied() === 'iban' ? 'Kopiert ✓' : 'Kopieren' }}</button></dd><dt>BIC</dt><dd class="copy-row"><span class="mono">{{ p.bic }}</span><button type="button" class="copy-btn" [class.done]="copied() === 'bic'" (click)="copy('bic', p.bic)" aria-label="BIC kopieren">{{ copied() === 'bic' ? 'Kopiert ✓' : 'Kopieren' }}</button></dd><dt>Betrag</dt><dd class="copy-row"><span>{{ money(p.amount) }}</span><button type="button" class="copy-btn" [class.done]="copied() === 'amount'" (click)="copy('amount', p.amount.toFixed(2).replace('.', ','))" aria-label="Betrag kopieren">{{ copied() === 'amount' ? 'Kopiert ✓' : 'Kopieren' }}</button></dd><dt>Verwendungszweck</dt><dd class="copy-row"><strong>{{ p.purpose }}</strong><button type="button" class="copy-btn" [class.done]="copied() === 'purpose'" (click)="copy('purpose', p.purpose)" aria-label="Verwendungszweck kopieren">{{ copied() === 'purpose' ? 'Kopiert ✓' : 'Kopieren' }}</button></dd><dt>GiroCode</dt><dd><img [src]="api.paymentQrUrl(o.id, o.accessToken)" width="180" height="180" alt="GiroCode (Zahlungs-QR-Code) für diese Überweisung" style="display:block;background:#fff"><small>Alle Überweisungsdaten sind schon ausgefüllt.</small><p style="margin:8px 0 0;font-weight:bold;color:var(--primary)">Hinweis: Bitte scanne diesen QR-Code direkt über den QR-Scanner in deiner Banking-App (z.&nbsp;B. George, Mein ELBA, Bank Austria) – nicht mit der normalen Handykamera.</p></dd></dl>
                <div class="notice"><svg ballIcon="wallet"></svg> Den Gesamtbetrag von <strong>{{ money(o.amount) }}</strong>@if (o.printed) { (inkl. {{ money(o.printFee) }} für gedruckte Ballkarten)} kannst du per Überweisung/GiroCode oder bar bei unserem Ticketverkauf bezahlen. Bei Barzahlung bitte die Bestellnummer {{ o.id }} nennen.</div>
                <div class="notice">Bitte gib im Verwendungszweck unbedingt deinen vollständigen Namen und deine Bestellnummer an: <strong>{{ p.purpose }}</strong>. Nur so können wir deine Zahlung zuordnen.</div>
              </div>
            }
            <a class="button light" style="margin-top:22px" href="#meine-tickets">Meine Tickets ansehen</a>
          </section>
          <aside class="summary">
            <span class="eyebrow">Deine Reservierung</span>
            <h2 class="mono">{{ o.id }}</h2>
            <div class="cart">
            @if (o.standingQty > 0) {
              <div class="cart-group">
                <div class="cart-row cart-head"><span class="cart-label">{{ typeLabel('standing') }}</span><span class="cart-count">{{ o.standingQty }} ×</span></div>
                @if (o.studentTickets) {
                  <div class="cart-row"><span class="cart-label">{{ o.studentTickets }} × HTL-Schülerpreis</span><span class="cart-price">{{ money(o.studentUnitPrice! * o.studentTickets) }}</span></div>
                }
                @if (o.standingQty - o.studentTickets > 0) {
                  <div class="cart-row"><span class="cart-label">{{ o.standingQty - o.studentTickets }} × {{ money(o.standingUnitPrice!) }}</span><span class="cart-price">{{ money(o.standingUnitPrice! * (o.standingQty - o.studentTickets)) }}</span></div>
                }
              </div>
            }
            @if (o.seatedQty > 0) {
              <div class="cart-group">
                <div class="cart-row cart-head"><span class="cart-label">{{ typeLabel('seated') }}</span><span class="cart-count">{{ o.seatedQty }} ×</span></div>
                @for (g of tableGroups(seatsByTable(o.seats), inventory.halls()); track g.hall) {
                  <span class="cart-sub">{{ g.hall }}</span>
                  @for (t of g.tables; track t.table) {
                    <div class="cart-row"><span class="cart-label">Tisch {{ t.table }} · {{ t.qty }} {{ t.qty === 1 ? 'Platz' : 'Plätze' }}</span><span class="cart-price">{{ money(seatUnit(o, t.hall) * t.qty) }}</span></div>
                  }
                }
              </div>
            }
            @if (o.printed) {
              <div class="cart-group">
                <div class="cart-row"><span class="cart-label">{{ o.cards ?? o.qty }} × gedruckte Ballkarte</span><span class="cart-price">{{ money(o.printFee) }}</span></div>
              </div>
            }
            </div>
            <div class="summary-total"><span>Gesamt</span><strong>{{ isFree(o) ? 'Gratis' : money(o.amount) }}</strong></div>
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
  private readonly toast = inject(ToastService);
  /** Which payment field was just copied (for the button's confirmation state). */
  readonly copied = signal<string | null>(null);
  private copyTimer: ReturnType<typeof setTimeout> | undefined;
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
  readonly isFree = isFree;
  readonly typeLabel = typeLabel;
  readonly seatsByTable = seatsByTable;
  readonly tableGroups = tableGroups;
  readonly dateOnly = dateOnly;
  readonly config = inject(ConfigStore);

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copyTimer));
  }

  /** Seat surcharge per seat in a hall, as fixed in the order. */
  seatUnit(o: Order, hall: number): number {
    return o.seatLines?.find((l) => l.hall === hall)?.unitPrice ?? 0;
  }

  ibanGroups(iban: string): string {
    return iban.replace(/\s/g, '').replace(/(.{4})(?!$)/g, '$1 ');
  }

  /** 1-click copy for the transfer details; the button confirms for 1.6 s. */
  async copy(key: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(key);
      this.toast.show('Kopiert!');
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.copied.set(null), 1600);
    } catch {
      this.toast.show('Kopieren nicht möglich – bitte markieren und manuell kopieren.');
    }
  }
}
