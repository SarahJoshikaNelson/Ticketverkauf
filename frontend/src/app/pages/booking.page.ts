import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { BookingStore } from '../core/booking.store';
import { ConfigStore } from '../core/config.store';
import { money, tableGroups, ticketSummary, typeLabel } from '../core/format';
import { HALL_OUTLINES } from '../core/hall-outlines';
import { InventoryStore, seatCount } from '../core/inventory.store';
import { TableLayout } from '../core/models';
import { ModalService } from '../core/modal.service';
import { PresaleStore } from '../core/presale.store';
import { SessionService } from '../core/session.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { IconDirective } from '../layout/icon.directive';
import { availabilityView } from './availability';
import { AvailabilityOverviewComponent } from './availability-overview.component';
import { FloorPlanComponent, TableView } from './floor-plan.component';

/** Size of the seat popup next to a table (desktop, width also in the styles), to keep it in the window. */
const POPUP_WIDTH = 248;
const POPUP_HEIGHT = 190;
/** Page scroll (px) the desktop popup tolerates before it closes. */
const SCROLL_SLOP = 48;
/** Phones: map instead of a static plan, popup as a sheet, bottom bar (same breakpoint as the CSS). */
const PHONE = '(max-width: 650px)';

@Component({
  selector: 'ball-booking-page',
  imports: [
    HeaderComponent,
    FooterComponent,
    IconDirective,
    AvailabilityOverviewComponent,
    FloorPlanComponent,
  ],
  host: {
    style: 'display: contents',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closePopup()',
    '(window:resize)': 'onWindowResize()',
    '(window:scroll)': 'onWindowScroll()',
  },
  styles: `
    .seat-popup {
      position: fixed;
      z-index: 50;
      width: 248px;
      box-sizing: border-box;
      padding: 16px;
      background: #fff;
      border: 1px solid var(--line);
      border-radius: 6px;
      box-shadow: 0 10px 30px rgba(60, 20, 30, 0.18);
    }
    .seat-popup-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 10px;
    }
    .seat-popup-head span,
    .seat-popup p {
      font-size: 0.8rem;
      color: var(--muted);
    }
    .seat-popup p {
      margin: 4px 0 14px;
    }
    .seat-popup .quantity {
      justify-content: space-between;
    }
    .seat-popup .quantity span {
      flex: 1;
    }
    .seat-popup .button {
      width: 100%;
      margin-top: 14px;
    }
    .mobile-bar,
    .mobile-bar-space {
      display: none;
    }
    @media (max-width: 650px) {
      /* The plan box spans the full screen width, so tables get as big as possible. */
      .hall-plan {
        margin-inline: calc(50% - 50vw);
        padding-inline: 6px;
        border-inline: 0;
        border-radius: 0;
      }
      .hall-tabs {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        margin: 16px 0 12px;
      }
      .hall-tabs .pill {
        padding: 8px 4px;
        border-radius: 14px;
        font-size: 0.8125rem;
        line-height: 1.4;
        overflow-wrap: anywhere;
      }
      .hall-tabs .pill:last-child:nth-child(odd) {
        grid-column: 1 / -1;
      }
      .hall-remaining {
        font-size: 0.75rem;
      }
      @media (max-width: 359px) {
        .hall-tabs {
          grid-template-columns: 1fr;
        }
        .hall-tabs .pill {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          padding-inline: 12px;
        }
        .hall-remaining {
          white-space: nowrap;
        }
      }
      .hall-availability {
        font-size: 0.8125rem;
        line-height: 1.5;
        margin-bottom: 12px;
      }
      /* Selection and "Weiter" always in reach while choosing. */
      .mobile-bar {
        display: flex;
        position: fixed;
        z-index: 40;
        left: 0;
        right: 0;
        bottom: 0;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        padding: 12px 18px calc(12px + env(safe-area-inset-bottom));
        background: #fff;
        border-top: 1px solid var(--line);
        box-shadow: 0 -6px 20px rgba(60, 20, 30, 0.08);
      }
      .mobile-bar div {
        display: grid;
        font-size: 0.8rem;
        color: var(--muted);
      }
      .mobile-bar strong {
        font-size: 1rem;
        color: var(--ink);
      }
      .mobile-bar .button {
        flex: 0 0 auto;
      }
      .mobile-bar-space {
        display: block;
        height: 84px;
      }
      .seat-popup {
        left: 0 !important;
        right: 0;
        top: auto !important;
        bottom: 0;
        width: auto;
        border-radius: 14px 14px 0 0;
        padding-bottom: calc(16px + env(safe-area-inset-bottom));
      }
    }
  `,
  template: `
    <ball-header active="tickets" />
    @if (!ready()) {
      <main id="main" class="container section">
        <div class="empty">
          Die Ticketdaten konnten gerade nicht geladen werden.<br /><button
            class="text-link"
            (click)="inventory.load()"
          >
            Erneut versuchen
          </button>
        </div>
      </main>
    } @else if (presale.locked()) {
      <main class="container" id="main">
        <div class="page-head">
          <span class="eyebrow">{{
            config.saleMode() === 'PRESALE' ? 'Maturanten-Presale' : 'Ticketverkauf'
          }}</span>
          <h1>Bald geht's <span class="serif">los.</span></h1>
          <p class="presale-locked-message">{{ presale.lockedMessage() }}</p>
          @if (presale.linkError(); as err) {
            <div class="notice presale-notice presale-link-error" role="alert">
              <svg ballIcon="info"></svg> {{ err }}
            </div>
          }
        </div>
        <div class="empty presale-locked">
          @if (config.saleMode() === 'PRESALE') {
            Du bist Maturantin oder Maturant? Öffne den persönlichen Presale-Link aus deiner
            Einladungs-E-Mail, um deine Tickets zu sichern.<br />
          }
          <a href="#home" class="text-link">Zur Startseite</a>
        </div>
        <div class="notice green presale-notice vorball-teaser">
          <svg ballIcon="spark"></svg>
          <span
            ><strong>Vorball am 27.02. im Empire:</strong> Karten gibt's schon jetzt.
            <a class="text-link" href="#vorball">Zum Vorball</a></span
          >
        </div>
      </main>
    } @else {
      <main class="container" id="main">
        <div class="page-head">
          <span class="eyebrow">Dein Ticket zur Zielgeraden</span>
          <h1>Wir sehen uns <span class="serif">im Palais.</span></h1>
          <p>Such dir deinen Platz aus. Den Rest erledigen wir Schritt für Schritt.</p>
          <ball-availability-overview />
          @if (config.saleMode() === 'PRESALE' && presale.state() === 'valid') {
            <div class="notice green presale-notice presale-unlocked" role="status">
              <svg ballIcon="check"></svg>
              <span
                >Exklusiver Maturanten-Presale freigeschaltet{{
                  presale.email() ? ' für ' + presale.email() : ''
                }}. Dein Link gilt für eine Bestellung.</span
              >
            </div>
          }
          @if (config.presaleMessage(); as msg) {
            <div class="notice presale-notice" role="status">
              <svg ballIcon="calendar"></svg> {{ msg }}
            </div>
          }
        </div>
        <div class="steps" aria-label="Buchungsfortschritt">
          @for (name of stepNames; track name; let i = $index) {
            <div
              class="step"
              [class.active]="step() === i + 1"
              [class.complete]="step() > i + 1"
              [attr.aria-current]="step() === i + 1 ? 'step' : null"
            >
              <span>{{ step() > i + 1 ? '✓' : i + 1 }}</span>{{ name }}
            </div>
          }
        </div>
        <div class="booking-layout">
          <div class="booking-content">
            @if (step() > 1 && booking.holdUntil() !== null) {
              <div
                class="notice hold-timer"
                [class.soon]="booking.holdRemainingMs() <= 60_000"
                role="timer"
                aria-live="off"
              >
                <svg ballIcon="clock"></svg
                ><span
                  >Deine Plätze sind für <strong>{{ booking.holdLabel() }}</strong> Min.
                  reserviert.</span
                >
              </div>
            }
            @switch (step()) {
              @case (1) {
                <section class="panel">
                  <h2>Wie möchtest du mitfeiern?</h2>
                  <p class="small muted combine-hint">
                    Ein Sitzplatz ist ein <strong>Aufpreis zu deinem Ticket</strong>: Wähle
                    mindestens 1 Standard-Ticket, dann auf Wunsch deine Plätze – bis zu
                    {{ inventory.maxPerOrder() }} Tickets und {{ inventory.maxSeatsPerOrder() }}
                    Sitzplätze in einer Bestellung.
                  </p>
                  <div class="choice-grid ticket-kinds">
                    <div
                      class="choice ticket-kind"
                      [class.selected]="d().standingQty > 0"
                      [class.sold-out]="a.remaining('standing') === 0"
                    >
                      <svg ballIcon="ticket"></svg>
                      <h3>{{ typeLabel('standing') }}</h3>
                      <p>Ohne reservierten Sitzplatz.</p>
                      <strong>{{ money(inventory.prices().standing) }}</strong>
                      <small class="student-price"
                        >Online-Preis · an der Abendkassa
                        {{ money(inventory.prices().evening) }}</small
                      >
                      <span
                        class="ticket-availability"
                        [class.sold-out]="a.remaining('standing') === 0"
                      >
                        @if (a.remaining('standing') === 0) {
                          Ausverkauft
                        } @else {
                          Noch <b>{{ a.count('standing') }}</b>
                          {{ a.unitLabel('standing', a.remaining('standing')) }} verfügbar
                        }
                      </span>
                      <div class="kind-action">
                        <span id="standing-qty-label">Anzahl</span>
                        <div class="quantity" role="group" aria-labelledby="standing-qty-label">
                          <button
                            (click)="booking.changeQty(-1)"
                            aria-label="Ein Standard-Ticket weniger"
                            [disabled]="d().standingQty === 0"
                          >
                            −</button
                          ><span aria-live="polite">{{ d().standingQty }}</span
                          ><button
                            (click)="booking.changeQty(1)"
                            aria-label="Ein Standard-Ticket mehr"
                            [disabled]="d().standingQty >= booking.maxStanding()"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                    <div
                      class="choice ticket-kind"
                      [class.selected]="booking.seatedQty() > 0"
                      [class.sold-out]="a.remaining('seated') === 0"
                    >
                      <svg ballIcon="seat"></svg>
                      <h3>{{ typeLabel('seated') }}</h3>
                      <p>Fixer Platz an einem Tisch im Saal deiner Wahl.</p>
                      <strong
                        ><span class="price-from">ab</span>
                        {{ money(inventory.lowestSeatPrice()) }}</strong
                      >
                      <small class="student-price">pro Platz · Aufpreis zum Ticket</small>
                      <span
                        class="ticket-availability"
                        [class.sold-out]="a.remaining('seated') === 0"
                      >
                        @if (a.remaining('seated') === 0) {
                          Ausverkauft
                        } @else {
                          Noch <b>{{ a.count('seated') }}</b>
                          {{ a.unitLabel('seated', a.remaining('seated')) }} verfügbar
                        }
                      </span>
                      <div class="kind-action">
                        <span aria-live="polite">{{
                          booking.seatedQty() === 0
                            ? 'Noch kein Platz gewählt'
                            : booking.seatedQty() === 1
                              ? '1 Platz gewählt'
                              : booking.seatedQty() + ' Plätze gewählt'
                        }}</span>
                        @if (a.remaining('seated') > 0) {
                          <button class="text-link" type="button" (click)="scrollToPlan()">
                            Im Saalplan wählen
                          </button>
                        }
                      </div>
                    </div>
                  </div>
                  <p class="availability-note">
                    Aktuelle Verfügbarkeit. Offene Reservierungen sind bereits abgezogen; deine
                    Auswahl wird erst beim Absenden reserviert.
                  </p>
                  @if (booking.conflict(); as msg) {
                    <div class="notice booking-conflict" role="alert">
                      <svg ballIcon="info"></svg> {{ msg }}
                    </div>
                  }
                  @if (d().standingQty > a.remaining('standing')) {
                    <p class="error" role="status">
                      Für diese Anzahl sind nicht mehr genügend Standard-Tickets verfügbar. Bitte
                      passe deine Auswahl an.
                    </p>
                  }
                  <div
                    class="student-offer"
                    [class.active]="booking.studentTicketActive()"
                    [class.used]="auth.htlLoggedIn() && !auth.studentDiscountAvailable()"
                  >
                    <span class="student-offer-icon"><svg ballIcon="shield"></svg></span>
                    <div class="student-offer-text">
                      <strong>HTL-Schüler-Ticket</strong>
                      @if (!auth.htlLoggedIn()) {
                        <span
                          >Du bist an der HTL Leonding? Mit deinem HTL-Account bekommst du 1
                          Standard-Ticket zum Schülerpreis.</span
                        >
                      } @else if (auth.studentDiscountAvailable()) {
                        <span>{{
                          booking.studentTicketActive()
                            ? '1 Standard-Ticket zum Schülerpreis ist in deinem Warenkorb.'
                            : d().standingQty === 0
                              ? 'Gilt für 1 Standard-Ticket – wähle oben ein Ticket.'
                              : 'Einmal pro HTL-Account, für 1 Standard-Ticket. Weitere Tickets kosten den regulären Preis.'
                        }}</span>
                      } @else {
                        <span
                          >Dein Schüler-Ticket ist bereits gebucht – weitere Tickets kosten den
                          regulären Preis.</span
                        >
                      }
                    </div>
                    <div class="student-offer-price" aria-hidden="true">
                      <s>{{ money(inventory.prices().standing) }}</s><b>{{
                        money(inventory.prices().standingStudent)
                      }}</b>
                    </div>
                    @if (!auth.htlLoggedIn()) {
                      <button
                        type="button"
                        class="button light compact"
                        (click)="booking.loginForCheckout(1)"
                      >
                        HTL-Login
                      </button>
                    } @else if (auth.studentDiscountAvailable()) {
                      <label class="switch">
                        <input
                          type="checkbox"
                          role="switch"
                          [checked]="d().studentDiscount"
                          (change)="booking.setStudentDiscount(checked($event))"
                          [attr.aria-label]="
                            'HTL-Schülerpreis ' +
                            money(inventory.prices().standingStudent) +
                            ' für 1 Standard-Ticket verwenden'
                          "
                        /><span class="switch-track" aria-hidden="true"></span>
                      </label>
                    }
                  </div>
                  <div class="seat-section" id="seat-plan">
                    <h3>Sitzplätze wählen <span class="optional">optional</span></h3>
                    <p class="small muted">
                      Tippe auf einen Tisch und wähle, wie viele Plätze du dort möchtest. Die Plätze
                      am Tisch werden dir zugeteilt.
                    </p>
                    <div class="hall-tabs" aria-label="Saal wählen">
                      @for (name of inventory.halls(); track name; let i = $index) {
                        <button
                          class="pill"
                          [class.active]="d().hall === i"
                          (click)="booking.setHall(i)"
                          [attr.aria-pressed]="d().hall === i"
                        >
                          {{ name }}
                          <span class="hall-remaining"
                            >{{ money(inventory.seatPrice(i)) }} ·
                            {{ inventory.remaining('seated', i) }} frei</span
                          >
                        </button>
                      }
                    </div>
                    <p class="hall-availability" role="status">
                      {{ inventory.halls()[d().hall] }}:
                      <strong
                        >{{ inventory.remaining('seated', d().hall) }} von
                        {{ inventory.capacity(d().hall) }} Sitzplätzen</strong
                      >
                      noch verfügbar · {{ money(inventory.seatPrice(d().hall)) }} pro Platz.
                    </p>
                    @if (booking.seatsLocked()) {
                      <div class="notice seats-locked" role="status">
                        <svg ballIcon="ticket"></svg>
                        <span
                          >Sitzplätze gibt es nur zusätzlich zu einem Ticket. Wähle zuerst
                          mindestens 1 Standard-Ticket.</span
                        >
                        <button
                          type="button"
                          class="button light compact"
                          (click)="booking.setStandingQty(1)"
                          [disabled]="booking.maxStanding() === 0"
                        >
                          1 Standard-Ticket hinzufügen
                        </button>
                      </div>
                    }
                    <div
                      class="hall-plan"
                      [class.locked]="booking.seatsLocked()"
                      [attr.aria-disabled]="booking.seatsLocked() || null"
                    >
                      <ball-floor-plan
                        [tables]="hallTables()"
                        [outline]="outlines[inventory.halls()[d().hall]]"
                        [table]="tableView"
                        [map]="mobile()"
                        (pickTable)="pickTable($event)"
                      />
                      <div class="seat-legend">
                        <span><i></i>Frei</span><span><i class="selected"></i>Deine Auswahl</span
                        ><span><i class="occupied"></i>Belegt</span>
                      </div>
                    </div>
                    <p class="note-line">
                      <svg ballIcon="info"></svg> Bis zu {{ inventory.maxPerOrder() }} Tickets und
                      zusätzlich bis zu {{ inventory.maxSeatsPerOrder() }} Sitzplätze pro
                      Bestellung, auch in verschiedenen Sälen.
                    </p>
                  </div>
                </section>
              }
              @case (2) {
                <section class="panel">
                  <h2>Schön, dass du dabei bist.</h2>
                  @if (student()) {
                    <p class="small muted">
                      Du bestellst als HTL-Schüler:in – Name und E-Mail kommen aus deinem
                      HTL-Account.
                    </p>
                  } @else if (user()) {
                    <p class="small muted">
                      Du bestellst als Gast – Name und E-Mail sind schon ausgefüllt, die Tickets
                      findest du unter „Meine Tickets“.
                    </p>
                  } @else {
                    <p class="small muted">
                      Du bestellst ohne Konto.
                      <button class="text-link" (click)="modal.openLogin('checkout')">
                        Anmelden</button
                      >, um deine Tickets unter „Meine Tickets“ zu sammeln.
                    </p>
                  }
                  @if (d().mode === 'student' && !user()) {
                    <div class="notice">
                      Bitte melde dich mit deinem HTL-Account an. Du kommst danach direkt hierher
                      zurück.
                    </div>
                    <button class="button full" (click)="booking.loginForCheckout()">
                      <svg ballIcon="shield"></svg> Als HTL-Schüler anmelden
                    </button>
                  } @else {
                    <form id="contact-form" (submit)="submitContact($event)">
                      <div class="form-grid">
                        <label class="field"
                          ><span>Vor- und Nachname</span
                          ><input
                            name="name"
                            autocomplete="name"
                            [value]="d().name"
                            (input)="booking.updateField('name', value($event))"
                            placeholder="Dein vollständiger Name"
                            required
                            maxlength="100"
                        /></label>
                        <label class="field"
                          ><span>{{ student() ? 'Schul-E-Mail' : 'E-Mail-Adresse' }}</span
                          ><input
                            name="email"
                            type="email"
                            autocomplete="email"
                            [value]="d().email"
                            (input)="booking.updateField('email', value($event))"
                            placeholder="du@example.at"
                            required
                            maxlength="180"
                            [attr.readonly]="user() ? '' : null"
                        /></label>
                      </div>
                      <label class="check-field"
                        ><input
                          name="consent"
                          type="checkbox"
                          required
                          [checked]="d().consent"
                          (change)="booking.updateField('consent', checked($event))"
                        /><span
                          >Ich habe die
                          <button
                            type="button"
                            (click)="modal.open({ kind: 'legal', tab: 'privacy' })"
                          >
                            Datenschutzhinweise
                          </button>
                          gelesen und bin mit der Verarbeitung meiner Angaben für den Ticketkauf
                          einverstanden.</span
                        ></label
                      >
                      <div class="notice">
                        <svg ballIcon="mail"></svg> Du bekommst gleich eine E-Mail mit einem
                        Bestätigungslink. Erst nach deiner Bestätigung ist die Reservierung
                        verbindlich und du erhältst die Rechnung.
                      </div>
                    </form>
                  }
                </section>
                <button class="back-link" (click)="booking.back()">Zurück zur Ticketauswahl</button>
              }
              @default {
                <section class="panel">
                  <h2>Alles auf Start?</h2>
                  <p class="small muted">
                    Bitte überprüfe deine Angaben, bevor du verbindlich reservierst.
                  </p>
                  <dl class="review-list">
                    <dt>Name</dt>
                    <dd>{{ d().name }}</dd>
                    <dt>{{ student() ? 'Schul-E-Mail' : 'E-Mail-Adresse' }}</dt>
                    <dd>{{ d().email }}</dd>
                    <dt>Zugang</dt>
                    <dd>{{ student() ? 'Schülerkonto' : 'Gastbuchung' }}</dd>
                    <dt>Tickets</dt>
                    <dd>
                      {{
                        ticketSummary({
                          standingQty: d().standingQty,
                          seatedQty: booking.seatedQty(),
                        })
                      }}
                    </dd>
                    @if (d().tables.length) {
                      <dt>Deine Plätze</dt>
                      <dd>
                        @for (t of d().tables; track $index) {
                          @if (!$first) {
                            <br />
                          }
                          {{ inventory.tableSeatsLabel(t) }}
                        }
                      </dd>
                    }
                  </dl>
                  <h3 style="margin:28px 0 6px">
                    Möchtest du zusätzlich gedruckte Ballkarten zum Abholen?
                  </h3>
                  <p class="small muted">
                    Deine digitalen Tickets mit QR-Code bekommst du in jedem Fall per E-Mail.
                  </p>
                  <div class="choice-grid" role="radiogroup" aria-label="Gedruckte Ballkarten">
                    <button
                      class="choice"
                      role="radio"
                      [class.selected]="d().printed === false"
                      [attr.aria-checked]="d().printed === false"
                      (click)="booking.setPrinted(false)"
                    >
                      <svg ballIcon="mail"></svg>
                      <h3>Nur digital</h3>
                      <p>Tickets mit QR-Code per E-Mail.</p>
                      <strong>+ {{ money(0) }}</strong>
                    </button>
                    <button
                      class="choice"
                      role="radio"
                      [class.selected]="d().printed === true"
                      [attr.aria-checked]="d().printed === true"
                      (click)="booking.setPrinted(true)"
                    >
                      <svg ballIcon="ticket"></svg>
                      <h3>Digital + gedruckt</h3>
                      <p>Zusätzlich gedruckte Ballkarten zum Abholen bei unserem Ticketverkauf.</p>
                      <strong>+ {{ money(inventory.printedTicketFee()) }} pro Ballkarte</strong>
                    </button>
                  </div>
                  <div class="notice">
                    <svg ballIcon="calendar"></svg>
                    <strong
                      >Zahlungsfrist für Überweisungen: {{ config.deadlineDays() }} Tage ab
                      Reservierung</strong
                    >
                    – bei einer Reservierung heute also bis {{ config.dueDateIfReservedNow() }}.
                    Nicht rechtzeitig bezahlte Reservierungen werden automatisch storniert.
                  </div>
                  <div class="notice">
                    <svg ballIcon="wallet"></svg> Bezahlen kannst du nach der Bestätigung per
                    Überweisung (IBAN oder GiroCode) oder bar bei unserem Ticketverkauf.
                  </div>
                  <div class="notice">
                    <svg ballIcon="mail"></svg> Nach dem Absenden bekommst du eine E-Mail an
                    <strong>{{ d().email }}</strong>. Bitte bestätige darin deine Reservierung.
                  </div>
                </section>
                <button class="back-link" (click)="booking.back()">Angaben bearbeiten</button>
              }
            }
          </div>
          <aside class="summary" aria-label="Deine Buchungsübersicht">
            <span class="eyebrow">Dein Boxenstopp</span>
            <h2>Dein Abend beginnt hier.</h2>
            <span class="summary-badge" [class.discount]="booking.studentTicketActive()">
              <svg [ballIcon]="d().mode === 'student' ? 'shield' : 'user'"></svg>{{ modeBadge() }}
            </span>
            <div
              class="cart"
              [class.editable]="step() === 1"
              aria-label="Warenkorb"
              aria-live="polite"
            >
              @if (booking.quantity() === 0) {
                <p class="cart-empty">
                  Noch keine Tickets gewählt. Wähle Standard-Tickets, Sitzplätze oder beides.
                </p>
              }
              @if (d().standingQty > 0) {
                <div class="cart-group">
                  <div class="cart-row cart-head">
                    <span class="cart-label">{{ typeLabel('standing') }}</span>
                    @if (step() === 1) {
                      <span class="cart-stepper" role="group" aria-label="Anzahl Standard-Tickets">
                        <button
                          type="button"
                          (click)="booking.changeQty(-1)"
                          aria-label="Ein Standard-Ticket weniger"
                        >
                          −</button
                        ><span class="cart-stepper-value">{{ d().standingQty }}</span
                        ><button
                          type="button"
                          (click)="booking.changeQty(1)"
                          aria-label="Ein Standard-Ticket mehr"
                          [disabled]="d().standingQty >= booking.maxStanding()"
                        >
                          +
                        </button>
                      </span>
                      <button
                        type="button"
                        class="cart-remove"
                        (click)="booking.setStandingQty(0)"
                        aria-label="Alle Standard-Tickets entfernen"
                      >
                        <svg ballIcon="close"></svg>
                      </button>
                    } @else {
                      <span class="cart-count">{{ d().standingQty }} ×</span>
                    }
                  </div>
                  @if (booking.studentTicketActive()) {
                    <div class="cart-row">
                      <span class="cart-label">1 × HTL-Schülerpreis</span
                      ><span class="cart-price">{{
                        money(inventory.prices().standingStudent)
                      }}</span>
                    </div>
                  }
                  @if (booking.regularTickets() > 0) {
                    <div class="cart-row">
                      <span class="cart-label"
                        >{{ booking.regularTickets() }} ×
                        {{ money(inventory.prices().standing) }}</span
                      ><span class="cart-price">{{
                        money(inventory.prices().standing * booking.regularTickets())
                      }}</span>
                    </div>
                  }
                </div>
              }
              @if (booking.seatedQty() > 0) {
                <div class="cart-group">
                  <div class="cart-row cart-head">
                    <span class="cart-label">{{ typeLabel('seated') }}</span><span
                      class="cart-count"
                      >{{ booking.seatedQty() }} ×</span
                    >
                  </div>
                  @for (g of tableGroups(); track g.hall) {
                    <span class="cart-sub">{{ g.hall }}</span>
                    @for (t of g.tables; track t.table) {
                      <div class="cart-row">
                        <span class="cart-label"
                          >Tisch {{ t.table }} · {{ t.qty }}
                          {{ t.qty === 1 ? 'Platz' : 'Plätze' }}</span
                        ><span class="cart-price">{{
                          money(inventory.seatPrice(t.hall) * t.qty)
                        }}</span>
                        @if (step() === 1) {
                          <button
                            type="button"
                            class="cart-remove"
                            (click)="booking.removeTable(t)"
                            [attr.aria-label]="inventory.tableSeatsLabel(t) + ' entfernen'"
                          >
                            <svg ballIcon="close"></svg>
                          </button>
                        }
                      </div>
                    }
                  }
                </div>
              }
              @if (d().printed) {
                <div class="cart-group">
                  <div class="cart-row">
                    <span class="cart-label">{{ booking.cards() }} × gedruckte Ballkarte</span
                    ><span class="cart-price">{{ money(booking.printFee()) }}</span>
                  </div>
                </div>
              }
            </div>
            <div class="summary-total">
              <span>Gesamt</span><strong>{{ money(booking.total()) }}</strong>
            </div>
            @switch (step()) {
              @case (1) {
                <button
                  class="button yellow full"
                  (click)="continueToDetails()"
                  [disabled]="!booking.selectionAvailable() || booking.busy() || !config.open()"
                >
                  {{
                    !config.open()
                      ? config.closedLabel()
                      : booking.busy()
                        ? 'Plätze werden reserviert …'
                        : booking.quantity() === 0
                          ? 'Wähle mindestens 1 Ticket'
                          : 'Weiter zu deinen Daten'
                  }}
                </button>
              }
              @case (2) {
                <button class="button yellow full" type="submit" form="contact-form">
                  Buchung überprüfen
                </button>
              }
              @default {
                <button
                  class="button yellow full"
                  (click)="booking.placeOrder()"
                  [disabled]="booking.busy() || d().printed === null || !config.open()"
                >
                  Verbindlich reservieren
                </button>
              }
            }
            <p><svg ballIcon="shield"></svg> Bezahlung per Überweisung, keine Kartendaten nötig.</p>
            <p>Reservierung per E-Mail bestätigen. Danach erhältst du die Rechnung.</p>
          </aside>
        </div>
      </main>
      <!-- Outside the step panel: its animation transform would pin position:fixed to the panel. -->
      @if (step() === 1) {
        <div class="mobile-bar-space"></div>
        <div class="mobile-bar">
          <div>
            <span>{{
              booking.quantity() === 1 ? '1 Ticket' : booking.quantity() + ' Tickets'
            }}</span><strong>{{ money(booking.total()) }}</strong>
          </div>
          <button
            class="button yellow"
            (click)="continueToDetails()"
            [disabled]="!booking.selectionAvailable() || booking.busy() || !config.open()"
          >
            {{
              !config.open()
                ? config.closedLabel()
                : booking.busy()
                  ? 'Wird reserviert …'
                  : 'Weiter'
            }}
          </button>
        </div>
      }
      @if (popup(); as p) {
        <div
          class="seat-popup"
          role="dialog"
          [attr.aria-label]="'Plätze an Tisch ' + p.table"
          [style.left.px]="p.x"
          [style.top.px]="p.y"
        >
          <div class="seat-popup-head">
            <strong>Tisch {{ p.table }}</strong
            ><span>{{ inventory.halls()[d().hall] }}</span>
          </div>
          <p>
            Noch {{ inventory.freeAt(d().hall, p.table) - booking.seatsAt(p.table) }} von
            {{ tableSize(p.table) }} Plätzen frei · {{ money(inventory.seatPrice(d().hall)) }} pro
            Platz
          </p>
          <div class="quantity">
            <button
              (click)="booking.changeTableSeats(p.table, -1)"
              aria-label="Ein Platz weniger"
              [disabled]="booking.seatsAt(p.table) === 0"
            >
              −</button
            ><span aria-live="polite"
              >{{ booking.seatsAt(p.table) }}
              {{ booking.seatsAt(p.table) === 1 ? 'Platz' : 'Plätze' }}</span
            ><button
              class="seat-popup-more"
              (click)="booking.changeTableSeats(p.table, 1)"
              aria-label="Ein Platz mehr"
              [disabled]="
                booking.seatsAt(p.table) >= inventory.freeAt(d().hall, p.table) ||
                booking.seatsLeft() === 0
              "
            >
              +
            </button>
          </div>
          <button class="button" (click)="closePopup()">Fertig</button>
        </div>
      }
    }
    <ball-footer />
  `,
})
export class BookingPage {
  readonly inventory = inject(InventoryStore);
  readonly booking = inject(BookingStore);
  readonly modal = inject(ModalService);
  readonly config = inject(ConfigStore);
  readonly presale = inject(PresaleStore);
  readonly auth = inject(AuthService);
  readonly user = inject(SessionService).user;

  readonly ready = computed(() => this.inventory.data() !== null);
  readonly d = this.booking.draft;
  readonly step = this.booking.step;
  readonly student = computed(() => this.d().mode === 'student');
  readonly a = availabilityView(this.inventory);
  readonly stepNames = ['Ticket & Platz', 'Deine Daten', 'Überprüfen', 'Bestätigung'];
  readonly money = money;
  readonly typeLabel = typeLabel;
  readonly ticketSummary = ticketSummary;

  constructor() {
    // The presale link was checked by the resolver and kept in sessionStorage: drop the token from
    // the address bar (after the router has written the URL), so it is not shared by accident.
    if (inject(ActivatedRoute).snapshot.queryParamMap.has('presale')) {
      const location = inject(Location);
      setTimeout(() => location.replaceState('/tickets'));
    }
    // While seats are being chosen, keep the plan fresh so seats others just reserved show up.
    const poll = setInterval(() => {
      if (this.step() === 1 && !this.booking.busy()) void this.booking.refreshPlan();
    }, 15_000);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearInterval(poll));
    const phone = window.matchMedia?.(PHONE);
    const onChange = (e: MediaQueryListEvent) => {
      this.mobile.set(e.matches);
      this.closePopup();
    };
    phone?.addEventListener('change', onChange);
    destroyRef.onDestroy(() => phone?.removeEventListener('change', onChange));
  }

  scrollToPlan(): void {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById('seat-plan')
      ?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }

  /** Phones: the plan is a map (drag and pinch) and the popup is a sheet at the bottom. */
  readonly mobile = signal(window.matchMedia?.(PHONE).matches ?? false);
  readonly hallTables = computed(() => this.inventory.tables(this.d().hall));
  readonly outlines = HALL_OUTLINES;

  /** `scrollY`: the page's scroll position when the popup opened. */
  private readonly picked = signal<{
    hall: number;
    table: number;
    x: number;
    y: number;
    scrollY: number;
  } | null>(null);
  /** The open seat popup (screen position on desktop), if its table is in the hall shown. */
  readonly popup = computed(() => {
    const p = this.picked();
    return p && p.hall === this.d().hall ? p : null;
  });

  /** Opens the seat popup for the clicked table (a second click on it closes it). */
  pickTable({ table, anchor }: { table: number; anchor: HTMLElement }): void {
    if (this.popup()?.table === table) return this.closePopup();
    const r = anchor.getBoundingClientRect();
    const fitsRight = r.right + 8 + POPUP_WIDTH <= window.innerWidth - 8;
    const x = fitsRight ? r.right + 8 : Math.max(8, r.left - 8 - POPUP_WIDTH);
    const y = Math.max(8, Math.min(r.top, window.innerHeight - POPUP_HEIGHT - 8));
    this.picked.set({ hall: this.d().hall, table, x, y, scrollY: window.scrollY });
    setTimeout(() =>
      document.querySelector<HTMLElement>('.seat-popup-more')?.focus({ preventScroll: true }),
    );
  }

  closePopup(): void {
    this.picked.set(null);
  }

  /** Desktop: clicks outside the popup and outside the tables close it. */
  onDocumentClick(event: MouseEvent): void {
    if (this.popup() && !(event.target as Element).closest?.('.seat-popup, .fp-hit'))
      this.closePopup();
  }

  /**
   * On desktop the popup is pinned next to its table, so real scrolling closes it. Small shifts
   * (the cart growing next to the plan moves the page a few pixels) keep it open.
   */
  onWindowScroll(): void {
    const p = this.popup();
    if (p && !this.mobile() && Math.abs(window.scrollY - p.scrollY) > SCROLL_SLOP)
      this.closePopup();
  }

  onWindowResize(): void {
    if (this.popup() && !this.mobile()) this.closePopup();
  }

  tableSize(table: number): number {
    const t = this.inventory.tables(this.d().hall).find((x) => x.number === table);
    return t ? seatCount(t) : 0;
  }

  readonly tableView = (t: TableLayout): TableView => {
    const hall = this.d().hall;
    const free = this.inventory.freeAt(hall, t.number);
    const selected = this.booking.seatsAt(t.number);
    const state = selected ? `, ${selected} ausgewählt` : free === 0 ? ', ausgebucht' : '';
    return {
      taken: this.inventory.occupiedAt(hall, t.number),
      selected,
      active: this.popup()?.table === t.number,
      // Seats need a standard ticket first (see the notice above the plan).
      disabled: (free === 0 && selected === 0) || (this.booking.seatsLocked() && selected === 0),
      label: `${this.inventory.halls()[hall]}, Tisch ${t.number}: ${free} von ${seatCount(t)} Plätzen frei${state}`,
    };
  };

  chooseStudent(): void {
    if (!this.booking.chooseStudent()) this.modal.openLogin('checkout');
  }

  /**
   * "Weiter zu deinen Daten": signed-in buyers (guest with name + e-mail, or HTL) continue directly;
   * everyone else first gets the choice guest / HTL login.
   */
  continueToDetails(): void {
    if (this.auth.loggedIn()) void this.booking.next();
    else this.modal.openLogin('checkout');
  }

  /** One short pill above the cart; the prices themselves are in the line items. */
  readonly modeBadge = computed(() => {
    if (this.booking.studentTicketActive()) return 'HTL-Schülerrabatt aktiv';
    return this.d().mode === 'student' ? 'HTL-Account' : 'Gastbestellung';
  });

  /** Chosen tables by hall (hall order), so the hall name shows once above its tables. */
  readonly tableGroups = computed(() => tableGroups(this.d().tables, this.inventory.halls()));

  submitContact(event: SubmitEvent): void {
    event.preventDefault();
    const form = new FormData(event.target as HTMLFormElement);
    const result = this.booking.submitContact(
      String(form.get('name') ?? ''),
      String(form.get('email') ?? ''),
      form.get('consent') === 'on',
    );
    if (result === 'login') this.modal.openLogin('checkout');
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }
}
