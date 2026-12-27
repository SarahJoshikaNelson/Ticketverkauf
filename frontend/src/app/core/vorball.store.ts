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
const GRATIS_KEY = 'ball-vorball-gratis';

/** `none`: no link; `valid`; `used`: already used for a card; `invalid`; `error`: not checkable. */
export type GratisState = 'none' | 'valid' | 'used' | 'invalid' | 'error';

export const VORBALL_PICKUP_HINT =
  'Hinweis: Die Tickets für den Vorball sind keine digitalen Tickets. Nach Zahlungseingang holst du deine physischen Karten direkt bei uns an der HTL Leonding ab.';
export const VORBALL_PICKUP_SHORT =
  'Physische Karte – Abholung an der HTL Leonding. Kein digitales Ticket / kein QR-Code.';

/**
 * Vorball am Empire: a shop of its own next to the Maturaball (separate stock, prices and orders).
 * The availability is a hint; the server checks the stock and computes every price. The last order
 * of this tab is kept in sessionStorage, so the confirmation survives a reload.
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
  /** Maturanten gratis link (`#vorball?gratis=<token>`), kept in sessionStorage for this tab. */
  readonly gratisToken = signal<string | null>(readGratis());
  readonly gratisState = signal<GratisState>('none');
  /** Address the gratis link belongs to; the free card is always ordered for it. */
  readonly gratisEmail = signal<string | null>(null);
  /** A valid gratis link: exactly 1 Vorball-Ticket, nothing to pay. */
  readonly gratis = computed(() => this.gratisState() === 'valid');
  readonly gratisError = computed(() => {
    switch (this.gratisState()) {
      case 'used':
        return 'Dieser Gratis-Link wurde bereits für eine Karte verwendet und gilt nur einmal.';
      case 'invalid':
        return 'Dieser Gratis-Link ist ungültig. Bitte verwende den Link aus deiner E-Mail.';
      case 'error':
        return 'Dein Gratis-Link konnte gerade nicht geprüft werden. Bitte lade die Seite neu.';
      default:
        return null;
    }
  });
  private idempotencyKey: string | null = null;
  private idempotentBody: string | null = null;

  readonly categories = computed(() => this.availability()?.categories ?? []);
  readonly maxPerOrder = computed(() => this.availability()?.maxPerOrder ?? 10);
  readonly quantity = computed(() => this.qty().event + this.qty().season);
  readonly total = computed(() =>
    this.gratis() ? 0 : this.categories().reduce((sum, c) => sum + c.price * this.qty()[c.type], 0),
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
    if (this.gratis()) return; // the gratis link is worth exactly 1 Vorball-Ticket
    const next = Math.max(0, Math.min(this.qty()[type] + delta, this.max(type)));
    this.qty.update((q) => ({ ...q, [type]: next }));
  }

  /**
   * Route resolver: availability plus the gratis link from the URL (or the one kept in this tab).
   * Never rejects.
   */
  async resolve(urlToken: string | null): Promise<boolean> {
    const ok = await this.load();
    const token = urlToken?.trim() || this.gratisToken();
    if (!token) {
      this.gratisState.set('none');
      return ok;
    }
    try {
      const res = await this.api.validateVorballGratis(token);
      if (res.valid) {
        this.rememberGratis(token);
        this.gratisEmail.set(res.email ?? null);
        this.gratisState.set('valid');
        this.qty.set({ event: 1, season: 0 });
      } else {
        this.forgetGratis();
        this.gratisState.set(res.used ? 'used' : 'invalid');
      }
    } catch {
      this.gratisState.set('error');
    }
    return ok;
  }

  /** Never rejects; `false` when the backend could not be reached. */
  async load(): Promise<boolean> {
    try {
      this.availability.set(await this.api.vorballAvailability());
      // Cap the selection to what is still there.
      if (this.gratis()) return true;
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
    const gratis = this.gratis() ? this.gratisToken() : null;
    const body: CreateVorballOrderRequest = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: (gratis ? (this.gratisEmail() ?? email) : email).trim().toLowerCase(),
      quantityEvent: gratis ? 1 : this.qty().event,
      quantitySeason: gratis ? 0 : this.qty().season,
      consent,
      ...(gratis ? { gratisToken: gratis } : {}),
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
      if (gratis) {
        // The link is used up: the next order is a normal one.
        this.forgetGratis();
        this.gratisState.set('none');
      }
      void this.load();
    } catch (err) {
      const e = ApiError.from(err);
      if (e.code === 'VORBALL_SOLD_OUT') {
        this.conflict.set(e.message);
        await this.load();
      } else if (e.code === 'VORBALL_GRATIS_USED' || e.code === 'VORBALL_GRATIS_INVALID') {
        this.forgetGratis();
        this.gratisState.set(e.code === 'VORBALL_GRATIS_USED' ? 'used' : 'invalid');
        this.qty.set({ event: 0, season: 0 });
      } else {
        this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** Back from the confirmation to the selection. */
  newOrder(): void {
    this.lastOrder.set(null);
    writeLastOrder(null);
  }

  private rememberGratis(token: string): void {
    this.gratisToken.set(token);
    try {
      sessionStorage.setItem(GRATIS_KEY, token);
    } catch {
      // storage unavailable: kept in memory only
    }
  }

  private forgetGratis(): void {
    this.gratisToken.set(null);
    this.gratisEmail.set(null);
    try {
      sessionStorage.removeItem(GRATIS_KEY);
    } catch {
      // ignore
    }
  }
}

function readGratis(): string | null {
  try {
    return sessionStorage.getItem(GRATIS_KEY);
  } catch {
    return null;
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
