import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiError, ApiService } from './api.service';
import { ConfigStore } from './config.store';

const STORAGE_KEY = 'ball-presale-token';

/** `none`: no link; `checking`; `valid`; `used`: an order already used it; `invalid`; `error`: not checkable. */
export type PresaleLinkState = 'none' | 'checking' | 'valid' | 'used' | 'invalid' | 'error';

export const PRESALE_LOCKED_MESSAGE =
  'Der Ticketverkauf ist bald verfügbar. Aktuell läuft der exklusive Presale für Maturantinnen und Maturanten.';
export const COMING_SOON_MESSAGE = 'Der Ticketverkauf ist bald verfügbar.';

/**
 * The Maturanten presale gate on the booking page. A presale invite link (`#tickets?presale=<token>`)
 * is checked with the backend and, when valid, kept in sessionStorage for this tab, so the booking
 * flow stays unlocked across reloads and the login redirect. The token travels with the seat hold
 * and the order; the backend checks it again and uses it up with the order.
 */
@Injectable({ providedIn: 'root' })
export class PresaleStore {
  private readonly api = inject(ApiService);
  private readonly config = inject(ConfigStore);

  readonly token = signal<string | null>(read());
  readonly state = signal<PresaleLinkState>('none');
  /** Address the link was sent to (shown as a hint). */
  readonly email = signal<string | null>(null);

  /** Whether the booking flow is hidden for this visitor right now. */
  readonly locked = computed(() => {
    const mode = this.config.saleMode();
    if (mode === 'COMING_SOON') return true;
    return mode === 'PRESALE' && this.state() !== 'valid';
  });

  readonly lockedMessage = computed(() =>
    this.config.saleMode() === 'COMING_SOON' ? COMING_SOON_MESSAGE : PRESALE_LOCKED_MESSAGE,
  );

  /** Error shown with the locked view when a link was given but cannot be used. */
  readonly linkError = computed(() => {
    switch (this.state()) {
      case 'used':
        return 'Dieser Presale-Link wurde bereits für eine Bestellung verwendet und gilt nur einmal.';
      case 'invalid':
        return 'Dieser Presale-Link ist ungültig. Bitte verwende den Link aus deiner Einladungs-E-Mail.';
      case 'error':
        return 'Dein Presale-Link konnte gerade nicht geprüft werden. Bitte lade die Seite neu.';
      default:
        return null;
    }
  });

  /** Token to send with holds and orders while the presale runs. */
  readonly orderToken = computed(() =>
    this.config.saleMode() === 'PRESALE' && this.state() === 'valid' ? this.token() : null,
  );

  /**
   * Booking page resolver: reloads the sale mode, then checks the link from the URL (or the one kept
   * in this tab). Never rejects.
   */
  async resolve(urlToken: string | null): Promise<void> {
    await this.config.load();
    const token = urlToken?.trim() || this.token();
    if (!token) {
      this.state.set('none');
      return;
    }
    this.state.set('checking');
    try {
      const res = await this.api.validatePresale(token);
      if (res.valid) {
        this.remember(token);
        this.email.set(res.email ?? null);
        this.state.set('valid');
      } else {
        this.forget();
        this.state.set(res.used ? 'used' : 'invalid');
      }
    } catch {
      this.state.set('error');
    }
  }

  /** The backend rejected the token on hold/order (`PRESALE_TOKEN_*`, `SALE_NOT_OPEN`). */
  rejected(e: ApiError): boolean {
    switch (e.code) {
      case 'PRESALE_TOKEN_USED':
        this.forget();
        this.state.set('used');
        return true;
      case 'PRESALE_TOKEN_INVALID':
        this.forget();
        this.state.set('invalid');
        return true;
      case 'PRESALE_TOKEN_REQUIRED':
      case 'SALE_NOT_OPEN':
        // The mode was switched meanwhile: reload it, the page then shows the locked view.
        void this.config.load();
        return true;
      default:
        return false;
    }
  }

  /** The order used the link up: the next visit needs a new one. */
  consumed(): void {
    if (this.config.saleMode() !== 'PRESALE') return;
    this.forget();
    this.state.set('none');
  }

  private remember(token: string): void {
    this.token.set(token);
    try {
      sessionStorage.setItem(STORAGE_KEY, token);
    } catch {
      // storage unavailable: kept in memory only
    }
  }

  private forget(): void {
    this.token.set(null);
    this.email.set(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

function read(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
