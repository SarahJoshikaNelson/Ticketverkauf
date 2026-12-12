import { Injectable, signal } from '@angular/core';
import { User } from './models';

const USER_KEY = 'ball-demo-user';
const BROWSER_KEY = 'ball-browser-v1';

interface BrowserRefs {
  orderIds: string[];
  loginMailIds: string[];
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
 * Demo login (sessionStorage, as in the prototype) plus the ids of the orders and login mails created
 * in this browser (localStorage). Bookings live on the server; these refs scope "Meine Tickets" and
 * the demo inbox to this browser.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  readonly user = signal<User | null>(read<User>(() => sessionStorage, USER_KEY));
  private readonly refs = signal<BrowserRefs>(
    read<BrowserRefs>(() => localStorage, BROWSER_KEY) ?? { orderIds: [], loginMailIds: [] },
  );
  readonly orderIds = () => this.refs().orderIds;
  readonly loginMailIds = () => this.refs().loginMailIds;

  setUser(user: User | null): void {
    this.user.set(user);
    write(() => sessionStorage, USER_KEY, user);
  }

  trackOrder(id: string): void {
    this.updateRefs({ ...this.refs(), orderIds: [...this.refs().orderIds, id] });
  }

  trackLoginMail(id: string): void {
    this.updateRefs({ ...this.refs(), loginMailIds: [...this.refs().loginMailIds, id] });
  }

  clear(): void {
    this.setUser(null);
    this.updateRefs({ orderIds: [], loginMailIds: [] });
  }

  private updateRefs(refs: BrowserRefs): void {
    this.refs.set(refs);
    write(() => localStorage, BROWSER_KEY, refs);
  }
}
