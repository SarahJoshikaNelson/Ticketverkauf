import { Component, computed, inject } from '@angular/core';
import { BookingStore } from '../core/booking.store';
import { ConfigStore } from '../core/config.store';
import { money } from '../core/format';
import { InventoryStore } from '../core/inventory.store';
import { ModalService } from '../core/modal.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { availabilityView } from './availability';
import { FEATURED, PHOTO_CREDIT } from './memories';

@Component({
  selector: 'ball-home-page',
  imports: [HeaderComponent, FooterComponent, IconDirective],
  host: { style: 'display: contents' },
  styles: `
    .ticket-card .ticket-availability {
      margin: 10px 0 0;
      font-size: .875rem;
      line-height: 1.4;
      font-weight: 500;
      color: var(--primary);
    }
    .ticket-card .ticket-availability b {
      font-size: 1.125rem;
      font-weight: 700;
    }
    .ticket-card .ticket-availability.sold-out {
      color: var(--red);
    }
  `,
  template: `
    <ball-header active="home" />
    <main id="main">
      <section class="hero">
        <div class="container hero-inner">
          <p class="eyebrow">Der Maturaball der HTL Leonding</p>
          <h1 class="hero-title"><span class="cars">CARS</span><span class="main-title">5 Jahre auf<span>der Überholspur.</span></span></h1>
          <p class="hero-copy">Fünf Jahre Vollgas. Eine unvergessliche Nacht.<br>Feiern wir gemeinsam unsere Zielgerade.</p>
          <div class="hero-buttons"><a class="button yellow" href="#tickets"><svg ballIcon="ticket"></svg> Jetzt Tickets sichern</a><a class="button outline" href="#gallery">Rückblick Maturaball 2026</a></div>
          <div class="hero-stamp" aria-label="Fünf Jahre. Eine Nacht."><span>FÜNF JAHRE.</span><strong>EINE NACHT.</strong><span>UNSER FINALE.</span></div>
          <div class="racing-line"></div>
          <div class="hero-art"><img src="assets/grand-tourer.svg" alt="Roter Sportwagen mit gelbem Rennstreifen"></div>
          <div class="hero-bottom"><span><svg ballIcon="pin"></svg> Im Palais</span><span><svg ballIcon="calendar"></svg> Termin folgt</span><span><svg ballIcon="spark"></svg> Black Tie. Full Speed.</span></div>
          <span class="hero-edition">LEONDING · THE GRADUATION EDITION</span>
        </div>
      </section>
      <div class="checker" aria-hidden="true"></div>
      <section class="section container">
        <div class="section-heading"><div><span class="eyebrow">Deine Eintrittskarte ins Finale</span><h2>Bereit für die <span class="serif">Zielgerade?</span></h2></div></div>
        @if (config.presaleMessage(); as msg) {
          <div class="notice presale-notice" role="status"><svg ballIcon="calendar"></svg> {{ msg }}</div>
        }
        @if (ready()) {
          <div class="tickets-preview">
            @for (type of types; track type) {
              <article class="ticket-card">
                <div>
                  <span class="ticket-icon"><svg [ballIcon]="type === 'seated' ? 'seat' : 'ticket'"></svg></span>
                  <h3>{{ type === 'seated' ? 'Sitzplatz' : 'Standard-Ticket' }}</h3>
                  <p>{{ type === 'seated' ? 'Fixer Platz an einem Tisch – als Aufpreis zu deinem Ticket.' : 'Balleintritt. An der Abendkassa ' + money(inventory.prices().evening) + '.' }}</p>
                  <span class="ticket-availability" [class.sold-out]="a.remaining(type) === 0">@if (a.remaining(type) === 0) {Ausverkauft} @else {Noch <b>{{ a.count(type) }}</b> verfügbar}</span>
                  @if (type === 'standing') {<p class="student-price">HTL-Schüler:innen: 1 Ticket um {{ money(inventory.prices().standingStudent) }} – mit HTL-Login.</p>}
                </div>
                <div class="ticket-right">
                  <div class="price">@if (type === 'seated') {<small class="price-from">ab</small> {{ money(inventory.lowestSeatPrice()) }}<small>pro Platz</small>} @else {{{ money(inventory.prices().standing) }}<small>pro Person</small>}</div>
                  <button class="button" [class.light]="type === 'standing'" (click)="booking.startTicket(type)" [disabled]="a.remaining(type) === 0 || !config.open()">{{ !config.open() ? config.closedLabel() : a.remaining(type) === 0 ? 'Ausverkauft' : 'Ticket auswählen' }}</button>
                </div>
              </article>
            }
          </div>
        } @else {
          <div class="empty">Die Tickets konnten gerade nicht geladen werden.<br><a href="#tickets" class="text-link">Zur Ticketbuchung</a></div>
        }
      </section>
      <section class="memory-section">
        <div class="container section">
          <div class="section-heading"><div><span class="eyebrow">Ein Blick in den Rückspiegel</span><h2>Was für eine <span class="serif">Nacht.</span></h2></div><a class="text-link" href="#gallery">Zum Rückblick</a></div>
          <div class="memory-grid">
            @for (m of memories; track m.file) {
              <button class="memory-card" (click)="modal.open({ kind: 'memory', index: m.index })" [attr.aria-label]="m.title + ' öffnen – ' + m.alt"><img [src]="m.preview" [alt]="m.alt" loading="lazy"><span class="memory-caption"><strong>{{ m.title }}</strong></span></button>
            }
          </div>
          <p class="note-line"><svg ballIcon="camera"></svg> Maturaball vom 6. März 2026 · Fotos von {{ photoCredit }}</p>
        </div>
      </section>
      <section class="container closing"><div><span class="eyebrow">Gemeinsam bis zur Ziellinie</span><h2>Fünf Jahre, die <span class="serif">verbinden.</span></h2></div><div><p>Hinter diesem Abend steckt unser Jahrgang. Und hinter unserem Jahrgang eine Schule, die uns auf den Weg gebracht hat.</p><a class="text-link" href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer">Die HTL Leonding kennenlernen</a></div></section>
    </main>
    <ball-footer />
  `,
})
export class HomePage {
  readonly inventory = inject(InventoryStore);
  readonly booking = inject(BookingStore);
  readonly modal = inject(ModalService);
  readonly config = inject(ConfigStore);
  readonly ready = computed(() => this.inventory.data() !== null);
  readonly a = availabilityView(this.inventory);
  readonly types = ['standing', 'seated'] as const;
  readonly photoCredit = PHOTO_CREDIT;
  readonly memories = FEATURED;
  readonly money = money;
}