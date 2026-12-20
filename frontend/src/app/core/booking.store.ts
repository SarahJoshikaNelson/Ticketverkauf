import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './api.service';
import { AuthService } from './auth.service';
import { clientToken } from './client-token';
import { ConfigStore } from './config.store';
import { scrollTop } from './format';
import { InventoryStore } from './inventory.store';
import { Draft, Seat, TicketType, User } from './models';
import { randomId } from './random-id';
import { SessionService } from './session.service';
import { ToastService } from './toast.service';

const RESUME_KEY = 'ball-booking-resume';

function freshDraft(user: User | null): Draft {
  return {
    type: 'standing',
    qty: 1,
    seats: [],
    hall: 0,
    mode: user ? 'student' : 'guest',
    name: user?.name ?? '',
    email: user?.email ?? '',
    consent: false,
    printed: null,
    studentDiscount: true,
  };
}

/** The four-step booking flow. Availability shown to the user is a hint; the server decides. */
@Injectable({ providedIn: 'root' })
export class BookingStore {
  private readonly api = inject(ApiService);
  private readonly inventory = inject(InventoryStore);
  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly config = inject(ConfigStore);
  private readonly auth = inject(AuthService);

  readonly draft = signal<Draft>(freshDraft(this.session.user()));
  readonly step = signal(1);
  readonly busy = signal(false);
  /**
   * Idempotency key of the last submitted request body. Resending the identical body (double click,
   * retry after a lost response) reuses the key, so the server returns the first order instead of
   * booking twice; a changed selection gets a new key.
   */
  private idempotencyKey: string | null = null;
  private idempotentBody: string | null = null;
  /** Friendly explanation after someone else was faster (shown at the seat plan / quantity). */
  readonly conflict = signal<string | null>(null);

  /** End of this session's seat hold (epoch ms) while the form is filled in; `null` without one. */
  readonly holdUntil = signal<number | null>(null);
  private readonly now = signal(Date.now());
  private holdTimer: ReturnType<typeof setInterval> | undefined;
  readonly holdRemainingMs = computed(() => {
    const until = this.holdUntil();
    return until === null ? 0 : Math.max(0, until - this.now());
  });
  /** `09:59` */
  readonly holdLabel = computed(() => {
    const total = Math.ceil(this.holdRemainingMs() / 1000);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  });

  readonly quantity = computed(() => {
    const d = this.draft();
    return d.type === 'seated' ? d.seats.length : d.qty;
  });
  /**
   * One standard ticket at the HTL student price: signed in (student mode), discount not used yet,
   * and wanted. The server checks the same again and computes the real amount.
   */
  readonly studentTicketActive = computed(() => {
    const d = this.draft();
    return (
      d.type === 'standing' &&
      d.studentDiscount &&
      d.mode === 'student' &&
      this.auth.studentDiscountAvailable() &&
      this.quantity() > 0
    );
  });
  /** Tickets at the regular price. */
  readonly regularTickets = computed(() => this.quantity() - (this.studentTicketActive() ? 1 : 0));
  readonly ticketTotal = computed(() => {
    const prices = this.inventory.prices();
    const regular = prices[this.draft().type] * this.regularTickets();
    return this.studentTicketActive() ? regular + prices.standingStudent : regular;
  });
  readonly printFee = computed(() =>
    this.draft().printed ? this.inventory.printedTicketFee() * this.quantity() : 0,
  );
  readonly total = computed(() => this.ticketTotal() + this.printFee());
  readonly selectionAvailable = computed(() => {
    const d = this.draft();
    return (
      this.quantity() > 0 &&
      (d.type === 'standing'
        ? d.qty <= this.inventory.remaining('standing')
        : d.seats.every((s) => !this.inventory.isOccupied(s)))
    );
  });

  constructor() {
    this.resumeAfterLogin();
    // Signed in (also after returning from Keycloak): student mode uses the account's name and address.
    effect(() => {
      const user = this.session.user();
      untracked(() => {
        const d = this.draft();
        if (!user) {
          if (d.mode === 'student') this.patch({ mode: 'guest', email: '', consent: false });
          return;
        }
        // Auto-fill: the order is placed with the signed-in account (its name and e-mail address).
        const mode = user.accountType === 'guest' ? 'guest' : 'student';
        this.patch({
          mode,
          name: d.name && d.email === user.email ? d.name : user.name,
          email: user.email,
        });
      });
    });
  }

  /**
   * The Keycloak login leaves the app; keep the booking (step, selection, seat hold) in this tab
   * and continue in step 2 as a student afterwards.
   */
  async loginForCheckout(step = Math.max(2, this.step())): Promise<void> {
    const resume = {
      draft: { ...this.draft(), mode: 'student' },
      step,
      holdUntil: this.holdUntil(),
    };
    sessionStorage.setItem(RESUME_KEY, JSON.stringify(resume));
    await this.auth.login('#tickets');
  }

  private resumeAfterLogin(): void {
    try {
      const raw = sessionStorage.getItem(RESUME_KEY);
      sessionStorage.removeItem(RESUME_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { draft: Draft; step: number; holdUntil: number | null };
      this.draft.set({ ...freshDraft(null), ...saved.draft });
      this.step.set(saved.step);
      if (saved.holdUntil && saved.holdUntil > Date.now()) this.startHold(saved.holdUntil);
    } catch {
      // nothing to resume
    }
  }

  setStudentDiscount(on: boolean): void {
    this.patch({ studentDiscount: on });
  }

  private patch(change: Partial<Draft>): void {
    this.draft.update((d) => ({ ...d, ...change }));
  }

  startTicket(type: TicketType): void {
    this.dropHold();
    this.patch({ type });
    this.step.set(1);
    this.router.navigateByUrl('/tickets');
  }

  setType(type: TicketType): void {
    this.dropHold();
    this.patch({ type });
    this.conflict.set(null);
  }

  changeQty(delta: number): void {
    const max = Math.min(this.inventory.maxPerOrder(), this.inventory.remaining('standing'));
    this.patch({ qty: Math.max(1, Math.min(max, this.draft().qty + delta)) });
  }

  setHall(hall: number): void {
    this.patch({ hall });
  }

  toggleSeat(table: number, seatNo: number): void {
    this.conflict.set(null);
    const d = this.draft();
    const seat = { hall: d.hall, table, seat: seatNo };
    const idx = d.seats.findIndex(
      (s) => s.hall === seat.hall && s.table === table && s.seat === seatNo,
    );
    if (idx >= 0) this.patch({ seats: d.seats.filter((_, i) => i !== idx) });
    else if (d.seats.length < this.inventory.maxPerOrder() && !this.inventory.isOccupied(seat))
      this.patch({ seats: [...d.seats, seat] });
    else this.toast.show('Du kannst bis zu 6 Sitzplätze pro Buchung wählen.');
  }

  /**
   * "Weiter" in step 1. Seated: first holds the chosen seats for this browser session (10 minutes),
   * so nobody can take them while the form is filled in; if someone else was faster, stays at the
   * seat plan with a hint.
   */
  async next(): Promise<void> {
    if (!this.selectionAvailable() || this.busy()) return;
    if (!this.presaleOpen()) return;
    const d = this.draft();
    if (d.type === 'seated') {
      this.busy.set(true);
      try {
        const res = await this.api.holdSeats(d.seats);
        this.startHold(Date.parse(res.holdExpiresAt));
      } catch (err) {
        const e = ApiError.from(err);
        if (this.presaleClosedError(e)) return;
        if (e.code === 'SEAT_TAKEN') {
          this.inventory.markOccupied(e.seats);
          this.dropSeats(e.seats);
          this.conflict.set(
            'Mindestens ein ausgewählter Platz wurde gerade von jemand anderem reserviert. Bitte wähle einen anderen freien Platz aus.',
          );
          await this.inventory.load();
          this.dropSeats([]);
        } else {
          this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
        }
        return;
      } finally {
        this.busy.set(false);
      }
    }
    this.conflict.set(null);
    this.step.set(2);
    scrollTop();
  }

  back(): void {
    this.step.update((s) => Math.max(1, s - 1));
    // Back at the seat plan: give the held seats back; "Weiter" holds the (new) choice again.
    if (this.step() === 1) this.dropHold();
    scrollTop();
  }

  /**
   * Reloads the seat plan (polled while choosing). Seats someone else reserved meanwhile are taken
   * out of the selection with a hint.
   */
  async refreshPlan(): Promise<void> {
    if (!(await this.inventory.load())) return;
    const lost = this.draft().seats.filter((s) => this.inventory.isOccupied(s));
    if (lost.length) {
      this.dropSeats(lost);
      this.conflict.set(
        `${joinGerman(lost.map((s) => this.inventory.seatLabel(s)))} ${lost.length > 1 ? 'wurden' : 'wurde'} gerade von jemand anderem reserviert. Bitte wähle einen anderen freien Platz aus.`,
      );
    }
  }

  chooseGuest(): void {
    const user = this.session.user();
    // A guest account keeps its own data; an HTL user ordering "as guest" types them in.
    const keep = user?.accountType === 'guest';
    this.patch({
      mode: 'guest',
      consent: false,
      ...(user && !keep ? { name: '', email: '' } : {}),
      ...(keep ? { name: user!.name, email: user!.email } : {}),
    });
  }

  /** Returns false when the student still has to log in. */
  chooseStudent(): boolean {
    const user = this.session.user();
    this.patch({
      mode: 'student',
      consent: false,
      ...(user ? { name: user.name, email: user.email } : {}),
    });
    return !!user;
  }

  updateField(field: 'name' | 'email', value: string): void;
  updateField(field: 'consent', value: boolean): void;
  updateField(field: 'name' | 'email' | 'consent', value: string | boolean): void {
    this.patch({ [field]: value });
  }

  /** Contact form submit. Returns 'login' when the student login modal must be shown. */
  submitContact(name: string, email: string, consent: boolean): 'ok' | 'login' | 'invalid' {
    this.patch({ name: name.trim(), email: email.trim().toLowerCase(), consent });
    const d = this.draft();
    if (!d.name) {
      this.toast.show('Bitte gib deinen Namen an.');
      return 'invalid';
    }
    const user = this.session.user();
    if (d.mode === 'student' && (!user || d.email !== user.email)) return 'login';
    this.step.set(3);
    scrollTop();
    return 'ok';
  }

  setPrinted(printed: boolean): void {
    this.patch({ printed });
  }

  /** "Als Gast Tickets buchen" from the login dialog: switch mode only, keep entered data. */
  setGuestMode(): void {
    this.patch({ mode: 'guest' });
  }

  logout(): void {
    this.patch({ mode: 'guest', name: '', email: '', consent: false });
  }

  reset(): void {
    this.draft.set(freshDraft(null));
    this.step.set(1);
    this.idempotencyKey = null;
    this.idempotentBody = null;
    this.conflict.set(null);
    this.dropHold();
  }

  async placeOrder(): Promise<void> {
    const d = this.draft();
    if (
      this.step() !== 3 ||
      this.busy() ||
      !d.consent ||
      !d.name ||
      !d.email ||
      this.quantity() < 1
    )
      return;
    if (d.printed === null) {
      this.toast.show('Bitte wähle, ob du zusätzlich gedruckte Ballkarten möchtest.');
      return;
    }
    const user = this.session.user();
    if (d.mode === 'student' && (!user || user.email !== d.email)) {
      this.step.set(2);
      this.toast.show('Bitte melde dich zuerst mit deiner Schul-E-Mail an.');
      return;
    }
    if (!this.presaleOpen()) return;
    const known = d.type === 'seated' ? d.seats.filter((s) => this.inventory.isOccupied(s)) : [];
    if (known.length) return this.seatTaken(known);
    if (d.type === 'standing' && d.qty > this.inventory.remaining('standing'))
      return this.standingTaken();

    const body = {
      name: d.name.trim(),
      email: d.email.trim().toLowerCase(),
      mode: d.mode,
      type: d.type,
      qty: this.quantity(),
      seats: d.type === 'seated' ? d.seats : [],
      consent: d.consent,
      printed: d.printed,
      clientToken: clientToken(),
      studentDiscount: this.studentTicketActive(),
    };
    const bodyKey = JSON.stringify(body);
    if (bodyKey !== this.idempotentBody || !this.idempotencyKey) {
      this.idempotencyKey = randomId();
      this.idempotentBody = bodyKey;
    }

    this.busy.set(true);
    try {
      const order = await this.api.createOrder(body, this.idempotencyKey);
      this.session.trackOrder(order.id, order.accessToken);
      // Bought without login: keep name + e-mail as the guest login, so the navbar shows the name
      // and "Meine Tickets" lists the new order right away.
      if (!this.auth.loggedIn()) this.auth.continueAsGuest(order.name, order.email);
      this.stopHoldTimer(); // the hold became the order's reservation
      this.draft.set(freshDraft(user));
      this.step.set(1);
      this.idempotencyKey = null;
      this.idempotentBody = null;
      this.conflict.set(null);
      await this.inventory.load();
      await this.router.navigate(['/order', order.id]);
    } catch (err) {
      const e = ApiError.from(err);
      if (this.presaleClosedError(e)) {
        // handled
      } else if (e.code === 'SEAT_TAKEN') {
        // The server names the lost seats: show them as taken right away, then load the full plan.
        this.inventory.markOccupied(e.seats);
        this.seatTaken(e.seats);
        await this.inventory.load();
        this.patch({ seats: this.draft().seats.filter((s) => !this.inventory.isOccupied(s)) });
      } else if (e.code === 'STANDING_UNAVAILABLE') {
        await this.inventory.load();
        this.standingTaken();
      } else if (e.code === 'STUDENT_DISCOUNT_USED') {
        // Used meanwhile (e.g. in another tab): show the regular price and let the guest confirm again.
        this.patch({ studentDiscount: false });
        await this.auth.loadMe();
        this.toast.show(e.message);
      } else if (e.code === 'LOGIN_REQUIRED') {
        this.step.set(2);
        this.toast.show('Bitte melde dich zuerst mit deinem HTL-Account an.');
      } else {
        this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** The presale window as the frontend knows it; shows the reason when closed. */
  private presaleOpen(): boolean {
    if (this.config.open()) return true;
    this.toast.show(
      this.config.presaleMessage() ?? 'Der Online-Vorverkauf ist gerade nicht geöffnet.',
    );
    return false;
  }

  /** The server says the presale is closed (clock or settings changed): explain and refresh. */
  private presaleClosedError(e: ApiError): boolean {
    if (e.code !== 'PRESALE_NOT_STARTED' && e.code !== 'PRESALE_ENDED') return false;
    this.toast.show(e.message);
    void this.config.load();
    return true;
  }

  private startHold(until: number): void {
    this.holdUntil.set(until);
    this.now.set(Date.now());
    if (this.holdTimer === undefined) this.holdTimer = setInterval(() => this.tick(), 1000);
  }

  /** Runs every second while seats are held: counts down, and sends the guest back when it ends. */
  tick(now = Date.now()): void {
    this.now.set(now);
    const until = this.holdUntil();
    if (until === null || now < until || this.busy()) return;
    this.dropHold();
    this.step.set(1);
    this.conflict.set(
      'Deine 10-minütige Platzreservierung ist abgelaufen. Bitte wähle deine Plätze noch einmal – sind sie noch frei, kannst du direkt weitermachen.',
    );
    void this.inventory.load();
    scrollToSelection();
  }

  private stopHoldTimer(): void {
    clearInterval(this.holdTimer);
    this.holdTimer = undefined;
    this.holdUntil.set(null);
  }

  /** Ends the hold here and gives the seats back on the server (best effort). */
  private dropHold(): void {
    if (this.holdUntil() === null) return;
    this.stopHoldTimer();
    this.api.releaseSeats().catch(() => undefined);
  }

  /** Removes the given seats (and any now occupied one) from the selection. */
  private dropSeats(seats: Seat[]): void {
    const key = (s: Seat) => `${s.hall}-${s.table}-${s.seat}`;
    const gone = new Set(seats.map(key));
    this.patch({
      seats: this.draft().seats.filter((s) => !gone.has(key(s)) && !this.inventory.isOccupied(s)),
    });
  }

  /**
   * Someone else booked (some of) the chosen seats first: drop them from the selection, show the
   * plan of the hall where it happened and explain it in a friendly way.
   */
  private seatTaken(taken: Seat[]): void {
    const lost = taken.length
      ? taken
      : this.draft().seats.filter((s) => this.inventory.isOccupied(s));
    const key = (s: Seat) => `${s.hall}-${s.table}-${s.seat}`;
    const lostKeys = new Set(lost.map(key));
    this.patch({
      seats: this.draft().seats.filter(
        (s) => !lostKeys.has(key(s)) && !this.inventory.isOccupied(s),
      ),
      ...(lost.length ? { hall: lost[0].hall } : {}),
    });
    const names = joinGerman(lost.map((s) => this.inventory.seatLabel(s)));
    this.conflict.set(
      lost.length > 1
        ? `Oh, jemand war gerade eine Sekunde schneller! ${names} wurden soeben vergeben – bitte wähle andere freie Plätze aus.`
        : `Oh, jemand war gerade eine Sekunde schneller! ${names || 'Ein Platz'} wurde soeben vergeben – bitte wähle einen anderen freien Platz aus.`,
    );
    this.step.set(1);
    this.dropHold();
    scrollToSelection();
  }

  /** Too few standard tickets left: cap the quantity and explain. */
  private standingTaken(): void {
    const left = this.inventory.remaining('standing');
    if (left > 0) this.patch({ qty: Math.min(this.draft().qty, left) });
    this.conflict.set(
      left > 0
        ? `Oh, da war gerade jemand schneller! Es ${left === 1 ? 'ist nur noch 1 Standard-Ticket' : `sind nur noch ${left} Standard-Tickets`} verfügbar – bitte passe deine Anzahl an.`
        : 'Oh, da war gerade jemand schneller! Die Standard-Tickets sind leider ausverkauft.',
    );
    this.step.set(1);
    scrollToSelection();
  }
}

/** `A`, `A und B`, `A, B und C`. */
function joinGerman(items: string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`;
}

/** Brings the seat plan (or the quantity picker) into view once step 1 has rendered. */
function scrollToSelection(): void {
  setTimeout(() => {
    const target =
      document.querySelector('.booking-conflict') ?? document.querySelector('.hall-plan');
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  });
}
