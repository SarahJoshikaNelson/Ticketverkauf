import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './api.service';
import { clientToken } from './client-token';
import { ConfigStore } from './config.store';
import { scrollTop } from './format';
import { InventoryStore } from './inventory.store';
import { Draft, TableSeats, TicketType, User } from './models';
import { SessionService } from './session.service';
import { ToastService } from './toast.service';

function freshDraft(user: User | null): Draft {
  return {
    type: 'standing',
    qty: 1,
    tables: [],
    hall: 0,
    mode: user ? 'student' : 'guest',
    name: user?.name ?? '',
    email: user?.email ?? '',
    consent: false,
    printed: null,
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
    return d.type === 'seated' ? d.tables.reduce((n, t) => n + t.qty, 0) : d.qty;
  });
  readonly ticketTotal = computed(
    () => this.inventory.prices()[this.draft().type] * this.quantity(),
  );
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
        : d.tables.every((t) => t.qty <= this.inventory.freeAt(t.hall, t.table)))
    );
  });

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

  /** Seats chosen at a table of the current hall. */
  seatsAt(table: number): number {
    const d = this.draft();
    return d.tables.find((t) => t.hall === d.hall && t.table === table)?.qty ?? 0;
  }

  /** Changes the number of seats at a table of the current hall; 0 removes the table. */
  changeTableSeats(table: number, delta: number): void {
    this.conflict.set(null);
    const d = this.draft();
    if (delta > 0 && this.quantity() >= this.inventory.maxPerOrder()) {
      this.toast.show(`Du kannst bis zu ${this.inventory.maxPerOrder()} Sitzplätze pro Buchung wählen.`);
      return;
    }
    const current = this.seatsAt(table);
    const qty = Math.max(0, Math.min(current + delta, this.inventory.freeAt(d.hall, table)));
    const same = (t: TableSeats) => t.hall === d.hall && t.table === table;
    const tables = current
      ? d.tables.map((t) => (same(t) ? { ...t, qty } : t)).filter((t) => t.qty > 0)
      : qty
        ? [...d.tables, { hall: d.hall, table, qty }]
        : d.tables;
    this.patch({ tables });
  }

  /**
   * "Weiter" in step 1. Seated: first holds seats at the chosen tables for this browser session
   * (10 minutes), so nobody can take them while the form is filled in; if a table filled up
   * meanwhile, stays at the seat plan with the selection reduced and a hint.
   */
  async next(): Promise<void> {
    if (!this.selectionAvailable() || this.busy()) return;
    if (!this.presaleOpen()) return;
    const d = this.draft();
    if (d.type === 'seated') {
      this.busy.set(true);
      try {
        const res = await this.api.holdSeats(d.tables);
        this.startHold(Date.parse(res.holdExpiresAt));
      } catch (err) {
        const e = ApiError.from(err);
        if (this.presaleClosedError(e)) return;
        if (e.code === 'SEAT_TAKEN') {
          await this.inventory.load();
          this.capToFree(e.tables);
          this.conflict.set(tooFullMessage(e.tables, this.inventory.halls()));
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
   * Reloads the seat plan (polled while choosing). Tables that filled up meanwhile are reduced to
   * their free seats, with a hint.
   */
  async refreshPlan(): Promise<void> {
    if (!(await this.inventory.load())) return;
    const reduced = this.capToFree();
    if (reduced.length) this.conflict.set(tooFullMessage(reduced, this.inventory.halls()));
  }

  chooseGuest(): void {
    this.patch({
      mode: 'guest',
      consent: false,
      ...(this.session.user() ? { name: '', email: '' } : {}),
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

  /** "Als Gast Tickets buchen" from the login dialog: switch mode only, keep entered data. */
  setPrinted(printed: boolean): void {
    this.patch({ printed });
  }

  setGuestMode(): void {
    this.patch({ mode: 'guest' });
  }

  applyLogin(user: User): void {
    this.patch({ mode: 'student', name: user.name, email: user.email, consent: false });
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
    const known =
      d.type === 'seated'
        ? d.tables
            .filter((t) => t.qty > this.inventory.freeAt(t.hall, t.table))
            .map((t) => ({ ...t, qty: this.inventory.freeAt(t.hall, t.table) }))
        : [];
    if (known.length) return this.tablesTaken(known);
    if (d.type === 'standing' && d.qty > this.inventory.remaining('standing'))
      return this.standingTaken();

    const body = {
      name: d.name.trim(),
      email: d.email.trim().toLowerCase(),
      mode: d.mode,
      type: d.type,
      qty: this.quantity(),
      tables: d.type === 'seated' ? d.tables : [],
      consent: d.consent,
      printed: d.printed,
      clientToken: clientToken(),
    };
    const bodyKey = JSON.stringify(body);
    if (bodyKey !== this.idempotentBody || !this.idempotencyKey) {
      this.idempotencyKey = crypto.randomUUID();
      this.idempotentBody = bodyKey;
    }

    this.busy.set(true);
    try {
      const order = await this.api.createOrder(body, this.idempotencyKey);
      this.session.trackOrder(order.id);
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
        // The server names the tables that filled up and how many seats are still free there.
        await this.inventory.load();
        this.tablesTaken(e.tables);
      } else if (e.code === 'STANDING_UNAVAILABLE') {
        await this.inventory.load();
        this.standingTaken();
      } else if (e.code === 'LOGIN_REQUIRED') {
        this.step.set(2);
        this.toast.show('Bitte melde dich zuerst mit deiner Schul-E-Mail an.');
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

  /**
   * Reduces every chosen table to the seats still free there (as far as known: the loaded plan
   * and, if given, the server's 409 counts) and drops tables without any.
   *
   * @returns the tables that were reduced, with their new count
   */
  private capToFree(serverFree: TableSeats[] = []): TableSeats[] {
    const reduced: TableSeats[] = [];
    const tables = this.draft().tables.flatMap((t) => {
      const fromServer = serverFree.find((f) => f.hall === t.hall && f.table === t.table)?.qty;
      const free = Math.min(this.inventory.freeAt(t.hall, t.table), fromServer ?? Infinity);
      if (t.qty <= free) return [t];
      reduced.push({ ...t, qty: free });
      return free > 0 ? [{ ...t, qty: free }] : [];
    });
    if (reduced.length) this.patch({ tables });
    return reduced;
  }

  /**
   * Someone else was faster at (some of) the chosen tables: reduce the selection, show the plan of
   * the hall where it happened and explain it in a friendly way.
   */
  private tablesTaken(serverFree: TableSeats[]): void {
    const reduced = this.capToFree(serverFree);
    const shown = reduced.length ? reduced : serverFree;
    if (shown.length) this.patch({ hall: shown[0].hall });
    this.conflict.set(tooFullMessage(shown, this.inventory.halls()));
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

/** Explains which tables filled up and how many seats are left there. */
function tooFullMessage(tables: TableSeats[], halls: string[]): string {
  const parts = tables.map(
    (t) =>
      `an ${halls[t.hall]} · Tisch ${t.table} ${t.qty === 0 ? 'ist kein Platz mehr' : t.qty === 1 ? 'ist nur noch 1 Platz' : `sind nur noch ${t.qty} Plätze`} frei`,
  );
  const text = parts.length ? joinGerman(parts) : 'an einem Tisch sind nicht mehr genug Plätze frei';
  return `Oh, jemand war gerade eine Sekunde schneller! ${text[0].toUpperCase()}${text.slice(1)} – wir haben deine Auswahl angepasst, bitte prüfe sie.`;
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
