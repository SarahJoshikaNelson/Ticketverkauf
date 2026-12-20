import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { User } from './models';

/** Orders placed or looked up in this browser: booking number + access token (localStorage). */
const ORDERS_KEY = 'ball-my-orders-v1';

export interface OrderRef {
  id: string;
  token: string;
}

function readRefs(): OrderRef[] {
  try {
    const refs = JSON.parse(localStorage.getItem(ORDERS_KEY) ?? '[]') as OrderRef[];
    return Array.isArray(refs)
      ? refs.filter((r) => r && typeof r.id === 'string' && typeof r.token === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * Who is shopping: the signed-in account (HTL or guest account, from AuthService). Orders opened in
 * this browser keep their access token here, so the order page can show them again.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly auth = inject(AuthService);
  readonly user = computed<User | null>(() => {
    const me = this.auth.me();
    return me?.authenticated && me.email
      ? {
          name: me.name ?? me.username ?? me.email,
          email: me.email,
          role: me.accountType === 'guest' ? 'guest' : me.isAdmin ? 'admin' : 'student',
          accountType: me.accountType ?? 'htl',
        }
      : null;
  });

  readonly orderRefs = signal<OrderRef[]>(readRefs());

  /** Remembers an order (placed, confirmed via e-mail link or looked up) for "Meine Tickets". */
  trackOrder(id: string, token: string | undefined | null): void {
    if (!id || !token) return;
    const refs = [...this.orderRefs().filter((r) => r.id !== id), { id, token }];
    this.orderRefs.set(refs);
    this.write(() => localStorage.setItem(ORDERS_KEY, JSON.stringify(refs)));
  }

  tokenFor(id: string): string | null {
    return this.orderRefs().find((r) => r.id === id)?.token ?? null;
  }

  private write(action: () => void): void {
    try {
      action();
    } catch {
      /* storage unavailable: keep in-memory state only */
    }
  }
}
