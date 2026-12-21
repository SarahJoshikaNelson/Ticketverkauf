import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './api.service';
import { adminStats, filterOrders, ordersCsv } from './format';
import { InventoryStore } from './inventory.store';
import { AdminStats, Order, PaymentMethod } from './models';
import { ToastService } from './toast.service';

export type AdminTab = 'overview' | 'orders' | 'seats' | 'tools';
/** Order list views: all, paid, payment outstanding, e-mail unconfirmed, cancelled. */
export type AdminView = 'all' | 'paid' | 'payment' | 'email' | 'cancelled';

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

  constructor() {
    // Logged out (button, 401 or inactivity): forget the customer data held in memory.
    const auth = inject(AuthService);
    effect(() => {
      if (!auth.isAdmin())
        untracked(() => {
          this.orders.set([]);
          this.finance.set(null);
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
