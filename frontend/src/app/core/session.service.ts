import { Injectable, signal } from '@angular/core';
import { User } from './models';

const USER_KEY = 'ball-user';
const BROWSER_KEY = 'ball-browser-v1';

interface BrowserRefs {
  orderIds: string[];
}

function read<T>(storage: () => Storage, key: string): T | null {
  try {
    return JSON.parse(storage().getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: unknown): void {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: keep in-memory state only */
  }
}

/**
 * The signed-in school account and the ids of the orders placed in this browser (both localStorage).
 * The login link from the e-mail usually opens in a new tab; the `storage` event carries the login
 * over to the tab that asked for it, so the booking can continue there.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  readonly user = signal<User | null>(read<User>(() => localStorage, USER_KEY));
  private readonly refs = signal<BrowserRefs>({
    orderIds: read<BrowserRefs>(() => localStorage, BROWSER_KEY)?.orderIds ?? [],
  });
  readonly orderIds = () => this.refs().orderIds;

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('storage', (e) => {
      if (e.key === USER_KEY) this.user.set(read<User>(() => localStorage, USER_KEY));
    });
  }

  setUser(user: User | null): void {
    this.user.set(user);
    write(() => localStorage, USER_KEY, user);
  }

  trackOrder(id: string): void {
    this.updateRefs({ ...this.refs(), orderIds: [...this.refs().orderIds, id] });
  }

  private updateRefs(refs: BrowserRefs): void {
    this.refs.set(refs);
    write(() => localStorage, BROWSER_KEY, refs);
  }
}
