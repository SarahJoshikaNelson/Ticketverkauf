import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './api.service';
import { scrollTop } from './format';
import { InventoryStore } from './inventory.store';
import { Draft, TicketType, User } from './models';
import { SessionService } from './session.service';
import { ToastService } from './toast.service';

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

  readonly draft = signal<Draft>(freshDraft(this.session.user()));
  readonly step = signal(1);
  readonly busy = signal(false);
  /** Reused for retries of the same reviewed booking so a lost response cannot book twice. */
  private idempotencyKey: string | null = null;

  readonly quantity = computed(() => {
    const d = this.draft();
    return d.type === 'seated' ? d.seats.length : d.qty;
  });
  readonly ticketTotal = computed(() => this.inventory.prices()[this.draft().type] * this.quantity());
  readonly printFee = computed(() => (this.draft().printed ? this.inventory.printedTicketFee() * this.quantity() : 0));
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

  private patch(change: Partial<Draft>): void {
    this.draft.update((d) => ({ ...d, ...change }));
  }

  startTicket(type: TicketType): void {
    this.patch({ type });
    this.step.set(1);
    this.router.navigateByUrl('/tickets');
  }

  setType(type: TicketType): void {
    this.patch({ type });
  }

  changeQty(delta: number): void {
    const max = Math.min(this.inventory.maxPerOrder(), this.inventory.remaining('standing'));
    this.patch({ qty: Math.max(1, Math.min(max, this.draft().qty + delta)) });
  }

  setHall(hall: number): void {
    this.patch({ hall });
  }

  toggleSeat(table: number, seatNo: number): void {
    const d = this.draft();
    const seat = { hall: d.hall, table, seat: seatNo };
    const idx = d.seats.findIndex((s) => s.hall === seat.hall && s.table === table && s.seat === seatNo);
    if (idx >= 0) this.patch({ seats: d.seats.filter((_, i) => i !== idx) });
    else if (d.seats.length < this.inventory.maxPerOrder() && !this.inventory.isOccupied(seat))
      this.patch({ seats: [...d.seats, seat] });
    else this.toast.show('Du kannst bis zu 6 Sitzplätze pro Buchung wählen.');
  }

  next(): void {
    if (!this.selectionAvailable()) return;
    this.step.set(2);
    scrollTop();
  }

  back(): void {
    this.step.update((s) => Math.max(1, s - 1));
    scrollTop();
  }

  chooseGuest(): void {
    this.patch({ mode: 'guest', consent: false, ...(this.session.user() ? { name: '', email: '' } : {}) });
  }

  /** Returns false when the student still has to log in. */
  chooseStudent(): boolean {
    const user = this.session.user();
    this.patch({ mode: 'student', consent: false, ...(user ? { name: user.name, email: user.email } : {}) });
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
    this.idempotencyKey = crypto.randomUUID();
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
  }

  async placeOrder(): Promise<void> {
    const d = this.draft();
    if (this.step() !== 3 || this.busy() || !d.consent || !d.name || !d.email || this.quantity() < 1) return;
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
    if (d.type === 'seated' && d.seats.some((s) => this.inventory.isOccupied(s))) return this.seatTaken();
    if (d.type === 'standing' && d.qty > this.inventory.remaining('standing')) {
      this.toast.show('Für diese Auswahl sind zu wenige Standard-Tickets verfügbar.');
      return;
    }

    this.busy.set(true);
    try {
      const order = await this.api.createOrder(
        {
          name: d.name.trim(),
          email: d.email.trim().toLowerCase(),
          mode: d.mode,
          type: d.type,
          qty: this.quantity(),
          seats: d.type === 'seated' ? d.seats : [],
          consent: d.consent,
          printed: d.printed,
        },
        (this.idempotencyKey ??= crypto.randomUUID()),
      );
      this.session.trackOrder(order.id);
      this.draft.set(freshDraft(user));
      this.step.set(1);
      this.idempotencyKey = null;
      await this.inventory.load();
      await this.router.navigate(['/order', order.id]);
    } catch (err) {
      const e = ApiError.from(err);
      if (e.code === 'SEAT_TAKEN') {
        await this.inventory.load();
        this.seatTaken();
      } else if (e.code === 'STANDING_UNAVAILABLE') {
        await this.inventory.load();
        this.toast.show('Für diese Auswahl sind zu wenige Standard-Tickets verfügbar.');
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

  private seatTaken(): void {
    this.step.set(1);
    this.patch({ seats: this.draft().seats.filter((s) => !this.inventory.isOccupied(s)) });
    this.toast.show('Ein Platz ist inzwischen belegt. Bitte prüfe deine Auswahl.');
  }
}
