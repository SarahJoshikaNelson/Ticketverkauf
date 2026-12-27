import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './api.service';
import { adminStats, filterOrders, ordersCsv } from './format';
import { InventoryStore } from './inventory.store';
import {
  AdminStats,
  Order,
  PaymentMethod,
  PresaleInviteResult,
  PresaleToken,
  SaleMode,
  VorballOrder,
  VorballStats,
} from './models';
import { ToastService } from './toast.service';

export type AdminTab = 'overview' | 'orders' | 'seats' | 'presale' | 'vorball' | 'tools';
/** Vorball order list views. */
export type VorballView = 'all' | 'awaiting_payment' | 'paid' | 'pickup' | 'cancelled';
/** Order list views: all, paid, payment outstanding, e-mail unconfirmed, cancelled. */
export type AdminView = 'all' | 'paid' | 'payment' | 'email' | 'cancelled';

export const SALE_MODE_LABELS: Record<SaleMode, string> = {
  COMING_SOON: 'Bald verfügbar',
  PRESALE: 'Maturanten-Presale',
  PUBLIC: 'Öffentlicher Verkauf',
};

@Injectable({ providedIn: 'root' })
export class AdminStore {
  private readonly api = inject(ApiService);
  private readonly inventory = inject(InventoryStore);
  private readonly toast = inject(ToastService);

  readonly tab = signal<AdminTab>('overview');
  readonly search = signal('');
  readonly filter = signal<AdminView>('all');
  readonly orders = signal<Order[]>([]);
  /** Exact money and ticket totals from the server (`null` until loaded or when loading failed). */
  readonly finance = signal<AdminStats | null>(null);
  readonly busy = signal(false);

  /** Presale tab: sale mode and invite links (loaded when the tab opens). */
  readonly saleMode = signal<SaleMode | null>(null);
  readonly presaleTokens = signal<PresaleToken[]>([]);
  readonly inviteResults = signal<PresaleInviteResult[] | null>(null);
  readonly presaleBusy = signal(false);
  readonly presaleLoaded = signal(false);
  readonly usedTokens = computed(
    () => this.presaleTokens().filter((t) => t.status === 'used').length,
  );

  /** Vorball tab (loaded when the tab opens; separate from the Maturaball's orders and stats). */
  readonly vorballOrders = signal<VorballOrder[]>([]);
  readonly vorballStats = signal<VorballStats | null>(null);
  readonly vorballSearch = signal('');
  readonly vorballFilter = signal<VorballView>('all');
  readonly vorballBusy = signal(false);
  /** Vorball gratis links for the Maturanten. */
  readonly vorballInvites = signal<PresaleToken[]>([]);
  readonly vorballInviteResults = signal<PresaleInviteResult[] | null>(null);
  readonly usedVorballInvites = computed(
    () => this.vorballInvites().filter((t) => t.status === 'used').length,
  );
  readonly vorballFiltered = computed(() => {
    const q = this.vorballSearch().trim().toLowerCase();
    const view = this.vorballFilter();
    return this.vorballOrders().filter((o) => {
      if (view === 'pickup' && !(o.status === 'paid' && !o.pickedUp)) return false;
      if (view !== 'all' && view !== 'pickup' && o.status !== view) return false;
      if (!q) return true;
      return [o.id, o.email, `${o.firstName} ${o.lastName}`].some((v) =>
        v.toLowerCase().includes(q),
      );
    });
  });

  constructor() {
    effect(() => {
      const tab = this.tab();
      if (tab === 'presale') untracked(() => void this.loadPresale());
      if (tab === 'vorball') untracked(() => void this.loadVorball());
    });
    // Logged out (button, 401 or inactivity): forget the customer data held in memory.
    const auth = inject(AuthService);
    effect(() => {
      if (!auth.isAdmin())
        untracked(() => {
          this.orders.set([]);
          this.finance.set(null);
          this.presaleTokens.set([]);
          this.inviteResults.set(null);
          this.vorballOrders.set([]);
          this.vorballStats.set(null);
          this.vorballInvites.set([]);
          this.vorballInviteResults.set(null);
        });
    });
  }

  readonly filtered = computed(() => filterOrders(this.orders(), this.search(), this.filter()));
  readonly stats = computed(() => adminStats(this.orders()));

  /** Orders and the finance totals together, so both always describe the same state. */
  async load(): Promise<boolean> {
    try {
      const [orders, finance] = await Promise.all([this.api.adminOrders(), this.api.adminStats()]);
      this.orders.set(orders);
      this.finance.set(finance);
      return true;
    } catch {
      return false;
    }
  }

  /** Vorball orders and stats together; never rejects. */
  async loadVorball(): Promise<boolean> {
    try {
      const [orders, stats, invites] = await Promise.all([
        this.api.adminVorballOrders(),
        this.api.adminVorballStats(),
        this.api.vorballInvites(),
      ]);
      this.vorballOrders.set(orders);
      this.vorballStats.set(stats);
      this.vorballInvites.set(invites);
      return true;
    } catch (err) {
      const e = ApiError.from(err);
      this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      return false;
    }
  }

  vorballMarkPaid(id: string, method: PaymentMethod): Promise<boolean> {
    return this.mutateVorball(
      () => this.api.vorballMarkPaid(id, method),
      'Zahlung erfasst. Die „Karte abholbereit“-E-Mail wurde verschickt.',
    );
  }

  vorballPickup(id: string, pickedUp: boolean): Promise<boolean> {
    return this.mutateVorball(
      () => this.api.vorballPickup(id, pickedUp),
      pickedUp ? 'Als abgeholt markiert.' : 'Abholung zurückgenommen.',
    );
  }

  vorballCancel(id: string): Promise<boolean> {
    return this.mutateVorball(
      () => this.api.vorballCancel(id),
      'Vorball-Bestellung storniert, Karten wieder frei.',
    );
  }

  private async mutateVorball(
    call: () => Promise<VorballOrder>,
    success: string,
  ): Promise<boolean> {
    if (this.vorballBusy()) return false;
    this.vorballBusy.set(true);
    try {
      await call();
      this.toast.show(success);
      return true;
    } catch (err) {
      const e = ApiError.from(err);
      this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      return false;
    } finally {
      await this.loadVorball();
      this.vorballBusy.set(false);
    }
  }

  /** Sale mode and all presale links; never rejects. */
  async loadPresale(): Promise<boolean> {
    try {
      const [mode, tokens] = await Promise.all([
        this.api.adminSaleMode(),
        this.api.presaleTokens(),
      ]);
      this.saleMode.set(mode);
      this.presaleTokens.set(tokens);
      this.presaleLoaded.set(true);
      return true;
    } catch (err) {
      const e = ApiError.from(err);
      this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      return false;
    }
  }

  async setSaleMode(mode: SaleMode): Promise<void> {
    if (this.presaleBusy() || mode === this.saleMode()) return;
    this.presaleBusy.set(true);
    try {
      this.saleMode.set(await this.api.setSaleMode(mode));
      this.toast.show(`Verkaufsmodus: ${SALE_MODE_LABELS[mode]}.`);
    } catch (err) {
      const e = ApiError.from(err);
      this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
    } finally {
      this.presaleBusy.set(false);
    }
  }

  /** E-mails a presale link to each pasted address; `true` when every address was sent. */
  async sendInvites(text: string): Promise<boolean> {
    if (this.presaleBusy() || !text.trim()) return false;
    this.presaleBusy.set(true);
    try {
      const results = await this.api.sendPresaleInvites(text);
      this.inviteResults.set(results);
      const sent = results.filter((r) => r.status === 'sent' || r.status === 'resent').length;
      this.toast.show(
        sent === 1 ? '1 Presale-Link verschickt.' : `${sent} Presale-Links verschickt.`,
      );
      this.presaleTokens.set(await this.api.presaleTokens());
      return sent === results.length;
    } catch (err) {
      const e = ApiError.from(err);
      this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      return false;
    } finally {
      this.presaleBusy.set(false);
    }
  }

  /** E-mails a Vorball gratis link to each pasted address; `true` when every address was sent. */
  async sendVorballInvites(text: string): Promise<boolean> {
    if (this.vorballBusy() || !text.trim()) return false;
    this.vorballBusy.set(true);
    try {
      const results = await this.api.sendVorballInvites(text);
      this.vorballInviteResults.set(results);
      const sent = results.filter((r) => r.status === 'sent' || r.status === 'resent').length;
      this.toast.show(
        sent === 1 ? '1 Gratis-Link verschickt.' : `${sent} Gratis-Links verschickt.`,
      );
      this.vorballInvites.set(await this.api.vorballInvites());
      return sent === results.length;
    } catch (err) {
      const e = ApiError.from(err);
      this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      return false;
    } finally {
      this.vorballBusy.set(false);
    }
  }

  /** Jumps to the order list with one status view (quick actions on the overview). */
  showOrders(view: AdminView): void {
    this.search.set('');
    this.filter.set(view);
    this.tab.set('orders');
  }

  find(id: string): Order | undefined {
    return this.orders().find((o) => o.id === id);
  }

  markPaid(id: string, method: PaymentMethod): Promise<boolean> {
    return this.mutate(
      () => this.api.markPaid(id, method),
      'Zahlung bestätigt. Die Eintrittskarten wurden per E-Mail verschickt.',
    );
  }

  cancel(id: string): Promise<boolean> {
    return this.mutate(() => this.api.cancelOrder(id), 'Buchung storniert und Plätze freigegeben.');
  }

  resetFilters(): void {
    this.search.set('');
    this.filter.set('all');
  }

  readonly pdfBusy = signal(false);

  /** "Gedruckte Tickets als PDF": downloads gedruckte-tickets.pdf (one ticket per page). */
  async downloadPrintedTickets(): Promise<void> {
    if (this.pdfBusy()) return;
    this.pdfBusy.set(true);
    try {
      const { blob, count } = await this.api.printedTicketsPdf();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gedruckte-tickets.pdf';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast.show(
        count === 1
          ? '1 gedrucktes Ticket als PDF exportiert.'
          : `${count} gedruckte Tickets als PDF exportiert.`,
      );
    } catch (err) {
      const e = ApiError.from(err);
      this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
    } finally {
      this.pdfBusy.set(false);
    }
  }

  /** Exports the current search/filter result. */
  exportCsv(): void {
    const orders = this.filtered();
    const blob = new Blob([ordersCsv(orders, this.inventory.halls())], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `maturaball-buchungen-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.toast.show(`${orders.length} Buchungen als CSV exportiert.`);
  }

  private async mutate(call: () => Promise<Order>, success: string): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try {
      await call();
      await Promise.all([this.load(), this.inventory.load()]);
      this.toast.show(success);
      return true;
    } catch (err) {
      const e = ApiError.from(err);
      this.toast.show(e.status === 0 ? NETWORK_ERROR_MESSAGE : e.message);
      await this.load();
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
