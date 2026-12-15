import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_BASE_URL, ApiService } from './api.service';

const TOKEN_KEY = 'ball-admin-token';
const ACTIVITY_KEY = 'ball-admin-activity';
/** Auto-logout after this much inactivity. */
export const ADMIN_IDLE_MS = 15 * 60 * 1000;
/** Lifetime of a server JWT. */
export const ADMIN_TOKEN_TTL_MS = 30 * 60 * 1000;
/** An active admin's JWT is renewed once it is this old (well before it expires). */
export const ADMIN_REFRESH_AFTER_MS = 10 * 60 * 1000;
const TICK_MS = 1_000;
const RETRY_MS = 30_000;
const ACTIVITY_EVENTS = ['pointerdown', 'mousemove', 'keydown', 'wheel', 'touchstart'] as const;

interface StoredToken {
  token: string;
  /** Epoch ms when the server stops accepting the JWT. */
  expiresAt: number;
}

function readToken(): StoredToken | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as StoredToken | null;
    return t && typeof t.token === 'string' && typeof t.expiresAt === 'number' ? t : null;
  } catch {
    return null;
  }
}

/**
 * Admin login state with sliding expiration. The JWT lives in sessionStorage (per tab). While the
 * admin is active it is swapped for a fresh one (`POST admin/refresh`) every 10 minutes, so work is
 * never interrupted; after 15 minutes without mouse, keyboard or touch activity the admin is logged
 * out (also on the server). A 401 from the admin API or a passed expiry also ends the session.
 */
@Injectable({ providedIn: 'root' })
export class AdminAuthService {
  private readonly api = inject(ApiService);
  private readonly stored = signal<StoredToken | null>(readToken());
  private readonly now = signal(Date.now());
  private readonly lastActivity = signal(
    Number(sessionStorage.getItem(ACTIVITY_KEY) ?? Date.now()),
  );
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastWrite = 0;
  private refreshing = false;
  private retryAt = 0;
  private readonly onActivity = () => this.touch();

  readonly authenticated = computed(() => this.stored() !== null);
  /** Why the admin was logged out (shown above the password form). */
  readonly notice = signal<string | null>(null);
  /** Time until the automatic logout (inactivity, or token expiry if no refresh happens). */
  readonly remainingMs = computed(() => {
    const t = this.stored();
    if (!t) return 0;
    return Math.max(0, Math.min(this.lastActivity() + ADMIN_IDLE_MS, t.expiresAt) - this.now());
  });
  /** Calm, minute-precise label; seconds only in the last minute. */
  readonly remainingLabel = computed(() => {
    const ms = this.remainingMs();
    return ms > 60_000
      ? `Auto-Logout in ${Math.ceil(ms / 60_000)} Min.`
      : `Auto-Logout in ${Math.ceil(ms / 1000)} s`;
  });
  readonly expiringSoon = computed(() => this.authenticated() && this.remainingMs() <= 60_000);

  constructor() {
    if (this.stored()) {
      // A reload keeps the session only if the tab was not idle for too long in the meantime.
      this.check();
      if (this.stored()) this.startWatching();
    }
  }

  get token(): string | null {
    return this.stored()?.token ?? null;
  }

  async login(password: string): Promise<void> {
    this.store(await this.api.adminLogin(password));
    this.notice.set(null);
    this.lastWrite = 0;
    this.touch();
    this.startWatching();
  }

  /** "Abmelden": blacklists the JWT's session on the server too (best effort). */
  logout(reason: string | null = null): void {
    const token = this.token;
    this.clear(reason);
    if (token) this.api.adminLogout(token).catch(() => undefined);
  }

  /** Token rejected or expired: back to the password form with a reason. */
  expire(reason: string): void {
    if (this.stored()) this.clear(reason);
  }

  /** Runs every second while logged in: auto-logout, expiry and sliding refresh. */
  check(now = Date.now()): void {
    const t = this.stored();
    if (!t) return;
    this.now.set(now);
    const lastActivity = this.lastActivity();
    if (now - lastActivity >= ADMIN_IDLE_MS) {
      this.logout('Automatisch abgemeldet wegen Inaktivität.');
    } else if (now >= t.expiresAt) {
      this.expire('Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.');
    } else {
      const issuedAt = t.expiresAt - ADMIN_TOKEN_TTL_MS;
      const activeSinceIssue = lastActivity > issuedAt;
      if (activeSinceIssue && now - issuedAt >= ADMIN_REFRESH_AFTER_MS && now >= this.retryAt) {
        void this.refresh(now);
      }
    }
  }

  private async refresh(now: number): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    const before = this.token;
    try {
      const res = await this.api.adminRefresh();
      // Ignore the answer if the admin logged out (or in again) meanwhile.
      if (this.token === before) this.store(res);
    } catch {
      // 401 already ended the session (interceptor); network errors retry a little later.
      this.retryAt = now + RETRY_MS;
    } finally {
      this.refreshing = false;
    }
  }

  private store(res: { token: string; expiresAt: string }): void {
    const stored = { token: res.token, expiresAt: Date.parse(res.expiresAt) };
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify(stored));
    this.stored.set(stored);
    this.now.set(Date.now());
  }

  private touch(): void {
    const now = Date.now();
    // Throttled: mousemove and wheel fire constantly.
    if (now - this.lastWrite < 5_000) return;
    this.lastWrite = now;
    this.lastActivity.set(now);
    sessionStorage.setItem(ACTIVITY_KEY, String(now));
  }

  private startWatching(): void {
    if (this.timer !== undefined) return;
    for (const e of ACTIVITY_EVENTS)
      document.addEventListener(e, this.onActivity, { passive: true });
    this.timer = setInterval(() => this.check(), TICK_MS);
  }

  private clear(reason: string | null): void {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(ACTIVITY_KEY);
    this.stored.set(null);
    this.notice.set(reason);
    this.retryAt = 0;
    clearInterval(this.timer);
    this.timer = undefined;
    for (const e of ACTIVITY_EVENTS) document.removeEventListener(e, this.onActivity);
  }
}

/**
 * Adds `Authorization: Bearer <jwt>` to admin API requests and drops the token on a 401, so the
 * admin page falls back to the password form.
 */
export const adminAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (!req.url.startsWith(`${base}/admin/`) || req.url === `${base}/admin/login`) return next(req);
  const auth = inject(AdminAuthService);
  const token = auth.token;
  const authed =
    token && !req.headers.has('Authorization')
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;
  return next(authed).pipe(
    catchError((err: unknown) => {
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        !req.url.endsWith('/admin/logout')
      ) {
        auth.expire('Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.');
      }
      return throwError(() => err);
    }),
  );
};
