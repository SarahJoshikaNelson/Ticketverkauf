import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './api.service';
import {
  CreateVorballOrderRequest,
  VorballAvailability,
  VorballCategoryType,
  VorballOrder,
} from './models';
import { randomId } from './random-id';
import { ToastService } from './toast.service';

const LAST_ORDER_KEY = 'ball-vorball-last-order';

export const VORBALL_PICKUP_HINT =
  'Hinweis: Die Tickets für den Vorball sind keine digitalen Tickets. Nach Zahlungseingang holst du deine physischen Karten direkt bei uns an der HTL Leonding ab.';
export const VORBALL_PICKUP_SHORT =
  'Physische Karte – Abholung an der HTL Leonding. Kein digitales Ticket / kein QR-Code.';

/**
 * Vorball am Empire: a shop of its own next to the Maturaball (separate stock, prices and orders).
 * Payment is by bank transfer only. The availability is a hint; the server checks the stock and
 * computes every price. An order first waits for the e-mail confirmation (link in the first mail,
 * `#vorball?confirm=<ref>&t=<token>`); only then the payment details are shown and mailed. The last
 * order of this tab is kept in sessionStorage, so the confirmation survives a reload.
 */
@Injectable({ providedIn: 'root' })
export class VorballStore {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);

  readonly availability = signal<VorballAvailability | null>(null);
  readonly qty = signal<Record<VorballCategoryType, number>>({ event: 0, season: 0 });
  readonly busy = signal(false);
  readonly lastOrder = signal<VorballOrder | null>(readLastOrder());
  /** Friendly explanation after the stock ran out meanwhile. */
  readonly conflict = signal<string | null>(null);
  /** Why the confirmation link did not work (unknown, cancelled, backend unreachable). */
  readonly confirmError = signal<string | null>(null);
  private idempotencyKey: string | null = null;
  private idempotentBody: string | null = null;

  readonly categories = computed(() => this.availability()?.categories ?? []);
  readonly maxPerOrder = computed(() => this.availability()?.maxPerOrder ?? 10);
  readonly quantity = computed(() => this.qty().event + this.qty().season);
  readonly total = computed(() =>
    this.categories().reduce((sum, c) => sum + c.price * this.qty()[c.type], 0),
  );
  /** `27.02.` */
  readonly dayMonth = computed(() => {
    const d = this.availability()?.date ?? '2027-02-27';
    return `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
  });
  readonly venue = computed(() => this.availability()?.venue ?? 'Empire');

  remaining(type: VorballCategoryType): number {
    return this.categories().find((c) => c.type === type)?.remaining ?? 0;
  }

  /** Highest count for one category: what is left there and the room left in the order. */
  max(type: VorballCategoryType): number {
    const others = this.quantity() - this.qty()[type];
    return Math.max(0, Math.min(this.remaining(type), this.maxPerOrder() - others));
  }

  change(type: VorballCategoryType, delta: number): void {
    const next = Math.max(0, Math.min(this.qty()[type] + delta, this.max(type)));
    this.qty.update((q) => ({ ...q, [type]: next }));
  }

  /** Never rejects; `false` when the backend could not be reached. */
  async load(): Promise<boolean> {
    try {
      this.availability.set(await this.api.vorballAvailability());
      // Cap the selection to what is still there.
      this.qty.update((q) => ({
        event: Math.min(q.event, this.remaining('event')),
        season: Math.min(q.season, this.remaining('season')),
      }));
      return true;
    } catch {
      return false;
    }
  }

  async placeOrder(firstName: string, lastName: string, email: string, consent: boolean) {
    if (this.busy() || this.quantity() === 0) return;
    const body: CreateVorballOrderRequest = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim().toLowerCase(),
      quantityEvent: this.qty().event,
      quantitySeason: this.qty().season,
      consent,
    };
    // An identical resend (double click, lost response) reuses the key: no second order.
    const bodyKey = JSON.stringify(body);
    if (bodyKey !== this.idempotentBody || !this.idempotencyKey) {
      this.idempotencyKey = randomId();
      this.idempotentBody = bodyKey;
    }
    this.busy.set(true);
    try {
      const order = await this.api.createVorballOrder(body, this.idempotencyKey);
      this.lastOrder.set(order);
      writeLastOrder(order);
      this.qty.set({ event: 0, season: 0 });
      this.idempotencyKey = null;
      this.idempotentBody = null;
      this.conflict.set(null);
      void this.load();
    } catch (err) {
      const e = ApiError.from(err);
      if (e.code === 'VORBALL_SOLD_OUT') {
        this.conflict.set(e.message);
        await this.load();
      } else {
        this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * The confirmation link from the first mail: confirms the e-mail address, then the page shows the
   * payment details. Never rejects (used by the route resolver).
   */
  async confirm(id: string, token: string): Promise<void> {
    this.confirmError.set(null);
    try {
      const order = await this.api.verifyVorballOrder(id, token);
      this.lastOrder.set(order);
      writeLastOrder(order);
    } catch (err) {
      const e = ApiError.from(err);
      this.confirmError.set(
        e.status === 0
          ? NETWORK_ERROR_MESSAGE
          : e.status === 404
            ? 'Dieser Bestätigungslink ist ungültig. Bitte öffne den Link direkt aus der E-Mail.'
            : e.message,
      );
    }
  }

  /** Back from the confirmation to the selection. */
  newOrder(): void {
    this.lastOrder.set(null);
    this.confirmError.set(null);
    writeLastOrder(null);
  }
}

function readLastOrder(): VorballOrder | null {
  try {
    const raw = sessionStorage.getItem(LAST_ORDER_KEY);
    return raw ? (JSON.parse(raw) as VorballOrder) : null;
  } catch {
    return null;
  }
}

function writeLastOrder(order: VorballOrder | null): void {
  try {
    if (order) sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
    else sessionStorage.removeItem(LAST_ORDER_KEY);
  } catch {
    // storage unavailable
  }
}
