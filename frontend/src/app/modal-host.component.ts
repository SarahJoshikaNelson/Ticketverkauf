import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AdminStore } from './core/admin.store';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './core/api.service';
import { BookingStore } from './core/booking.store';
import { money, SCHOOL_EMAIL, scrollTop, typeLabel } from './core/format';
import { InventoryStore } from './core/inventory.store';
import { ModalService } from './core/modal.service';
import { Mail } from './core/models';
import { SessionService } from './core/session.service';
import { ToastService } from './core/toast.service';
import { IconDirective } from './layout/icon.directive';
import { MEMORIES } from './pages/memories';
import { StatusBadgeComponent } from './pages/status-badge.component';

/**
 * Every dialog of the prototype, rendered into #modal-root. All markup stays in this one template so
 * that `.modal>…` child selectors from the prototype CSS keep matching (no component wrappers).
 */
@Component({
  selector: 'ball-modal-host',
  imports: [IconDirective, StatusBadgeComponent],
  host: { style: 'display: contents', '(document:keydown)': 'onKeydown($event)' },
  template: `
    @if (modal.state(); as st) {
      <div class="modal-overlay" (click)="onOverlayClick($event)">
        <section class="modal" [class.wide]="modal.wide()" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button class="modal-close" (click)="modal.close()" aria-label="Dialog schließen"><svg ballIcon="close"></svg></button>
          @switch (st.kind) {
            @case ('login') {
              <span class="eyebrow">Dein Schülerzugang</span><h2 id="modal-title">Willkommen im <span class="serif">Team.</span></h2><p>Melde dich mit deiner Schul-E-Mail an. Wir simulieren dafür einen persönlichen Anmeldelink.</p>
              <form id="login-form" (submit)="submitLogin($event)">
                <label class="field"><span>Vor- und Nachname</span><input name="name" required autocomplete="name" placeholder="Dein Name" maxlength="100"></label>
                <label class="field"><span>Schul-E-Mail-Adresse</span><input name="email" required type="email" autocomplete="email" placeholder="name@htl-leonding.ac.at" maxlength="180"><small>Demo-Domain: htl-leonding.ac.at, auch mit Subdomain. Kein echter Schul-Login.</small></label>
                <div id="login-error" class="error" role="alert">{{ loginError() }}</div>
                <button class="button full" type="submit" [disabled]="busy()">Demo-Anmeldelink anfordern</button>
              </form>
              <div class="modal-footer">Ohne Schulaccount? <button class="text-link" (click)="loginAsGuest()">Als Gast Tickets buchen</button></div>
            }
            @case ('login-mail') {
              @let mail = loginMail()!;
              <span class="eyebrow">Dein Schülerzugang</span><h2 id="modal-title">Post für dich.</h2><p>Der Anmeldelink für <strong>{{ mail.email }}</strong> liegt im Demo-Postfach. Es wird keine echte Nachricht verschickt.</p>
              <div class="email-preview"><div class="mail-meta">DEMO-E-MAIL · Schüleranmeldung</div><h3>Hallo {{ mail.name }}, willkommen zurück.</h3><p>Bestätige deine Demo-Anmeldung, um mit deiner Schul-E-Mail fortzufahren.</p><button class="button full" (click)="confirmLogin(mail.id)" [disabled]="busy()">Demo-Anmeldung bestätigen</button></div>
              <div class="modal-footer">Ein echter Schulzugang benötigt eine serverseitige Anmeldung. Diese Vorschau prüft nur die eingegebene Domain.</div>
            }
            @case ('inbox') {
              <span class="eyebrow">Nur in diesem Browser</span><h2 id="modal-title">Dein Demo-Postfach.</h2><p>Diese Nachrichten simulieren den E-Mail-Ablauf. Es wird keine echte E-Mail versendet.</p>
              @for (m of inboxMails(); track m.id) {
                <article style="border-top:1px solid var(--line);padding:18px 0">
                  <span class="badge">{{ m.kind === 'verify' ? 'E-Mail bestätigen' : m.kind === 'login' ? 'Schüleranmeldung' : 'Zahlungsinformationen' }}</span>
                  <h3 style="font-family:var(--body);font-size:.9rem;margin:12px 0 8px">{{ m.kind === 'verify' ? 'Ein letzter Klick vor der Zielgeraden.' : m.kind === 'login' ? 'Dein Zugang zum Schülerkonto.' : 'Deine Reservierung ist bestätigt.' }}</h3>
                  <p style="font-size:.72rem;margin-bottom:12px">An: {{ m.email }}@if (m.orderId) { · {{ m.orderId }}}</p>
                  @if (m.kind === 'login') {
                    <button class="button light compact" (click)="confirmLogin(m.id)" [disabled]="m.used || busy()">{{ m.used ? 'Anmeldelink bereits verwendet' : 'Demo-Anmeldung bestätigen' }}</button>
                  } @else {
                    <a class="button light compact" [attr.href]="'#order/' + m.orderId" (click)="modal.close()">{{ m.kind === 'verify' ? 'Zur E-Mail-Bestätigung' : 'Zahlungsinfos ansehen' }}</a>
                  }
                </article>
              } @empty {
                <div class="empty">Noch keine Demo-Nachrichten. Starte mit einer Ticketreservierung.</div>
              }
            }
            @case ('legal') {
              <span class="eyebrow">Transparent bis ins Detail</span><h2 id="modal-title">{{ legalTab() === 'privacy' ? 'Datenschutzhinweise.' : 'Impressum & Bildrechte.' }}</h2>
              <div class="legal-content">
                @if (legalTab() === 'privacy') {
                  <p>Dies ist ein privater Design- und Funktionsprototyp. Name, E-Mail-Adresse, Demo-Buchungen und Demo-Nachrichten werden ausschließlich im localStorage dieses Browsers gespeichert. Die Demo-Anmeldung liegt im sessionStorage. Es gibt keine echte Anmeldung, keinen E-Mail-Versand, keine Zahlungsabwicklung und kein Tracking.</p>
                  <p>Die Dateien und Schriftarten werden vom gleichen Hosting-Anbieter geladen. Bei Abruf des gehosteten Prototyps können technisch notwendige Verbindungsdaten beim Hosting-Anbieter anfallen. Externe Links öffnen die jeweilige Website.</p>
                  <h3>Deine Demo-Daten entfernen</h3>
                  <p>Mit dem folgenden Knopf werden sämtliche lokalen Buchungen und Demo-Anmeldungen gelöscht und die Beispielbuchungen neu eingesetzt.</p>
                  <button class="button light" (click)="modal.open({ kind: 'reset' })">Lokale Demo zurücksetzen</button>
                  <h3>Vor dem Echtbetrieb</h3>
                  <p>Verantwortliche Stelle, Kontakt, Zwecke und Rechtsgrundlagen, Speicherdauer, Dienstleister und Betroffenenrechte müssen für den tatsächlichen Betrieb ergänzt werden. Dieser Text ist kein fertiger Datenschutzhinweis für einen Ticketshop.</p>
                } @else {
                  <h3>Projektstatus</h3>
                  <p>Konzept für den Maturaball der HTL Leonding. Diese Vorschau ist kein offizieller Ticketshop. Veranstalter, verantwortliche Personen, Kontaktadresse und rechtliche Pflichtangaben sind vom Ballkomitee noch zu ergänzen. Die <a href="https://www.htl-leonding.at/" target="_blank" rel="noopener noreferrer" class="text-link">Schulhomepage</a> ist extern verlinkt.</p>
                  <h3>Eigene Gestaltung</h3>
                  <p>Fahrzeugmotiv und Ballillustrationen wurden für diesen Prototyp als eigene SVG-Grafiken erstellt. Das Fahrzeug trägt kein Markenlogo. Das bereitgestellte Moodboard dient als Stilreferenz; dessen Fahrzeugfoto und Schriftdateien wurden nicht übernommen.</p>
                  <h3>Schriften</h3>
                  <p>Anton und Poppins werden lokal eingebunden. Beide stehen unter der SIL Open Font License 1.1. <a href="assets/Anton-OFL.txt" target="_blank" rel="noopener" class="text-link">Lizenz Anton</a> · <a href="assets/Poppins-OFL.txt" target="_blank" rel="noopener" class="text-link">Lizenz Poppins</a>. Die geschwungenen Akzente verwenden Telma von Fontshare unter der <a href="assets/Telma-FFL.txt" target="_blank" rel="noopener" class="text-link">ITF Free Font License</a>.</p>
                  <h3>Ballfotos &amp; Namen</h3>
                  <p>Es werden keine echten Fotos des letzten Balls verwendet. Vor dem Einsetzen sind die Nutzungsrechte, Bildnachweise und die erforderlichen Freigaben für Personenaufnahmen zu klären. Der Titel „CARS“ wird ausschließlich typografisch im Automobil-Thema eingesetzt; es werden keine Filmfiguren, Filmlogos oder Fahrzeugmarken verwendet. Die finale Titel- und Veranstalterfreigabe steht noch aus.</p>
                }
              </div>
            }
            @case ('admin-order') {
              @if (adminOrder(); as o) {
                <span class="eyebrow">Finanzteam · Demo-Buchung</span><h2 id="modal-title">{{ o.id }}</h2><span ballStatusBadge [status]="o.status"></span>
                <dl class="review-list">
                  <dt>Name / E-Mail</dt><dd>{{ o.name }}<br>{{ o.email }}</dd>
                  <dt>Tickets / Betrag</dt><dd>{{ o.qty }} × {{ typeLabel(o.type) }} · {{ money(o.amount) }}</dd>
                  @if (o.seats.length) {
                    <dt>Plätze</dt><dd>@for (s of o.seats; track $index) {@if (!$first) {<br>}{{ inventory.seatLabel(s) }}}</dd>
                  }
                  <dt>Zugang</dt><dd>{{ o.mode === 'student' ? 'Schüler-Demokonto' : 'Gast' }}</dd>
                </dl>
                @if (o.status === 'email') {
                  <div class="notice">Die E-Mail muss zuerst im Demo-Postfach bestätigt werden. Eine unbestätigte Reservierung kann nicht als bezahlt markiert werden.</div>
                }
                @if (o.status === 'payment') {
                  <button class="button full" (click)="modal.open({ kind: 'payment-confirm', id: o.id })">Zahlungseingang erfassen</button>
                }
                @if (o.status === 'paid') {
                  <div class="notice green">Der Zahlungseingang ist in der Demo erfasst.</div>
                }
                @if (o.status !== 'cancelled') {
                  <button class="button light full" style="margin-top:12px" (click)="modal.open({ kind: 'cancel-confirm', id: o.id })">Demo-Buchung stornieren</button>
                } @else {
                  <div class="notice">Diese Buchung wurde storniert. Ihre Plätze sind freigegeben.</div>
                }
              }
            }
            @case ('payment-confirm') {
              @if (adminOrder(); as o) {
                <span class="eyebrow">Zahlungsabgleich</span><h2 id="modal-title">Zahlung eingegangen?</h2><p>Demo-Buchung <strong>{{ o.id }}</strong> für <strong>{{ money(o.amount) }}</strong> als bezahlt markieren? Diese Aktion simuliert den manuellen Bankabgleich.</p>
                <button class="button full" (click)="markPaid(o.id)" [disabled]="admin.busy()">Ja, Demo-Zahlung erfassen</button>
              }
            }
            @case ('cancel-confirm') {
              @if (adminOrder(); as o) {
                <span class="eyebrow">Reservierung aufheben</span><h2 id="modal-title">Buchung stornieren?</h2><p>Die Demo-Buchung <strong>{{ o.id }}</strong> wird storniert. Ihre Plätze werden wieder freigegeben.@if (o.status === 'paid') { Eine mögliche Rückzahlung wird hier nicht ausgeführt.}</p>
                <button class="button full" (click)="cancel(o.id)" [disabled]="admin.busy()">Demo-Buchung stornieren</button>
              }
            }
            @case ('memory') {
              @let i = memoryIndex();
              <h2 id="modal-title">{{ memories[i].title }}</h2><img class="lightbox-image" [src]="'assets/' + memories[i].file" alt="Eigene Ballillustration als Fotoplatzhalter"><p>Illustrationsvorschau · Hier folgt ein freigegebenes Foto des letzten Maturaballs mit Bildnachweis.</p>
              <div style="display:flex;gap:10px"><button class="button light compact" (click)="modal.open({ kind: 'memory', index: (i + 2) % 3 })">Vorheriges Motiv</button><button class="button light compact" (click)="modal.open({ kind: 'memory', index: (i + 1) % 3 })">Nächstes Motiv</button></div>
            }
            @case ('reset') {
              <h2 id="modal-title">Demo zurücksetzen?</h2><p>Deine lokalen Testbuchungen, Demo-E-Mails und die Demo-Anmeldung werden gelöscht. Die ursprünglichen Beispielbuchungen werden wiederhergestellt.</p>
              <button class="button full" (click)="resetDemo()" [disabled]="busy()">Demo-Daten jetzt zurücksetzen</button>
            }
          }
        </section>
      </div>
    }
  `,
})
export class ModalHostComponent {
  readonly modal = inject(ModalService);
  readonly admin = inject(AdminStore);
  readonly inventory = inject(InventoryStore);
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly booking = inject(BookingStore);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly busy = signal(false);
  readonly loginError = signal('');
  readonly memories = MEMORIES;
  readonly money = money;
  readonly typeLabel = typeLabel;

  // Typed views of the current dialog's payload.
  readonly loginMail = computed(() => {
    const s = this.modal.state();
    return s?.kind === 'login-mail' ? s.mail : null;
  });
  readonly inboxMails = computed<Mail[]>(() => {
    const s = this.modal.state();
    return s?.kind === 'inbox' ? s.mails : [];
  });
  readonly legalTab = computed(() => {
    const s = this.modal.state();
    return s?.kind === 'legal' ? s.tab : 'privacy';
  });
  readonly memoryIndex = computed(() => {
    const s = this.modal.state();
    return s?.kind === 'memory' ? s.index : 0;
  });
  readonly adminOrder = computed(() => {
    const s = this.modal.state();
    return s && 'id' in s ? this.admin.orders().find((o) => o.id === s.id) : undefined;
  });

  constructor() {
    // Each dialog opens fresh, as in the prototype.
    effect(() => {
      this.modal.state();
      this.loginError.set('');
    });
  }

  onOverlayClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal-overlay')) this.modal.close();
  }

  /** Escape closes; Tab is trapped inside the open dialog. */
  onKeydown(event: KeyboardEvent): void {
    if (!this.modal.state()) return;
    if (event.key === 'Escape') {
      this.modal.close();
      return;
    }
    if (event.key !== 'Tab') return;
    const root = document.getElementById('modal-root');
    const nodes = [
      ...(root?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,select,[tabindex="0"]') ?? []),
    ].filter((x) => !x.hidden);
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  async submitLogin(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.target as HTMLFormElement);
    const name = String(form.get('name') ?? '').trim();
    const email = String(form.get('email') ?? '').trim().toLowerCase();
    if (!name || !SCHOOL_EMAIL.test(email)) {
      this.loginError.set('Bitte gib deinen Namen und eine E-Mail der Demo-Schuldomain htl-leonding.ac.at an.');
      return;
    }
    await this.run(async () => {
      const mail = await this.api.requestLogin(name, email);
      this.session.trackLoginMail(mail.id);
      this.modal.open({ kind: 'login-mail', mail });
    });
  }

  async confirmLogin(mailId: string): Promise<void> {
    await this.run(async () => {
      const user = await this.api.confirmLogin(mailId);
      this.session.setUser(user);
      this.booking.applyLogin(user);
      this.modal.close();
      if (this.modal.loginPurpose === 'checkout') this.booking.step.set(2);
      else await this.router.navigateByUrl('/account');
      this.toast.show('Du bist im Schüler-Demokonto angemeldet.');
    });
  }

  loginAsGuest(): void {
    this.modal.close();
    this.booking.setGuestMode();
    if (!this.router.url.startsWith('/tickets')) this.router.navigateByUrl('/tickets');
  }

  async markPaid(id: string): Promise<void> {
    if (await this.admin.markPaid(id)) this.modal.close();
  }

  async cancel(id: string): Promise<void> {
    if (await this.admin.cancel(id)) this.modal.close();
  }

  async resetDemo(): Promise<void> {
    await this.run(async () => {
      await this.api.resetDemo();
      this.session.clear();
      this.booking.reset();
      this.admin.resetFilters();
      this.modal.close();
      await Promise.all([this.inventory.load(), this.admin.load()]);
      await this.router.navigateByUrl('/home');
      scrollTop();
      this.toast.show('Die lokale Demo wurde zurückgesetzt.');
    });
  }

  /** Runs a request with the dialog's buttons disabled; reports failures in the toast. */
  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      const e = ApiError.from(err);
      if (e.code === 'INVALID_SCHOOL_EMAIL') this.loginError.set(e.message);
      else if (e.code !== 'LOGIN_USED') this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
    } finally {
      this.busy.set(false);
    }
  }
}
