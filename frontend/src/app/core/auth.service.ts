import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, firstValueFrom, throwError } from 'rxjs';
import { API_BASE_URL, ApiService } from './api.service';
import { ConfigStore } from './config.store';
import { Me } from './models';

const TOKENS_KEY = 'ball-oidc-tokens';
/** Guest name + e-mail ("Weiter als Gast"), localStorage until logout. */
const PROFILE_KEY = 'ball-guest-profile';
/** Session key after confirming the guest's e-mail with the code ("Meine Tickets"), localStorage. */
const GUEST_KEY = 'ball-guest-session';

interface GuestProfile {
  name: string;
  email: string;
}
const PKCE_KEY = 'ball-oidc-pkce';

interface Tokens {
  access: string;
  refresh?: string;
  idToken?: string;
  /** Epoch ms when the access token expires. */
  expiresAt: number;
}

interface PendingLogin {
  verifier: string;
  state: string;
  /** Hash route to return to after the login, e.g. `#tickets`. */
  returnTo: string;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in: number;
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function base64Url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  arr.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(bytes: number): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/**
 * Login with the HTL Leonding Keycloak: Authorization Code flow with PKCE (S256) for the public
 * client from `GET config`. Tokens live in sessionStorage (per tab); the access token is renewed
 * with the refresh token shortly before it expires. `me` (from `GET me`) says whether the user is
 * an admin and still has the 23 € student ticket. The backend checks every token itself.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);
  private readonly config = inject(ConfigStore);
  private readonly tokens = signal<Tokens | null>(read<Tokens>(TOKENS_KEY));
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly guestToken = signal<string | null>(this.readGuestToken());
  private readonly guestProfile = signal<GuestProfile | null>(this.readProfile());

  readonly me = signal<Me | null>(null);
  /** Signed in with Keycloak (HTL) or as a guest (name + e-mail). */
  readonly loggedIn = computed(() => this.tokens() !== null || this.guestProfile() !== null);
  /** A guest whose address was confirmed by clicking a link from the mailbox: may load all orders. */
  readonly guestVerified = computed(
    () => this.tokens() === null && this.guestProfile() !== null && this.guestToken() !== null,
  );
  /** Signed in with the HTL Keycloak account. */
  readonly htlLoggedIn = computed(() => this.tokens() !== null);
  /** Only with a valid login AND the backend confirming the account is in ADMIN_USERS. */
  readonly isAdmin = computed(() => {
    const me = this.me();
    return (
      this.htlLoggedIn() &&
      me?.authenticated === true &&
      me.accountType !== 'guest' &&
      me.isAdmin === true
    );
  });
  readonly studentDiscountAvailable = computed(
    () => this.loggedIn() && !!this.me()?.canBuyStudentTicket,
  );

  get accessToken(): string | null {
    return this.tokens()?.access ?? null;
  }

  /** Session key of a signed-in guest account (sent as `X-Guest-Session`). */
  get guestSession(): string | null {
    return this.tokens() ? null : this.guestToken();
  }

  /**
   * "Weiter als Gast": signs the guest in with name + e-mail (kept in this browser). Enough for the
   * name in the navbar and the filled-in order form; "Meine Tickets" shows all orders of the address
   * once a link from the mailbox was clicked (login link or order confirmation).
   */
  continueAsGuest(name: string, email: string): void {
    const profile = { name: name.trim(), email: email.trim().toLowerCase() };
    if (this.guestProfile()?.email !== profile.email) this.dropGuestSession();
    this.store(PROFILE_KEY, JSON.stringify(profile));
    this.guestProfile.set(profile);
    this.me.set(this.guestMe(profile));
  }

  /** E-mails the login code (and link) for "Meine Tickets" to the stored guest's address. */
  async requestGuestLink(): Promise<void> {
    const p = this.guestProfile();
    if (p) await this.api.guestLink(p.name, p.email);
  }

  /** Login dialog, step 1: e-mails a 6-digit code to `email`; nobody is signed in yet. */
  async requestGuestCode(name: string, email: string): Promise<void> {
    await this.api.guestLink(name.trim(), email.trim().toLowerCase());
  }

  /** Login dialog, step 2: the code proves the address; the guest is signed in with it. */
  async verifyGuestCode(email: string, code: string): Promise<void> {
    this.adoptGuestSession(
      await this.api.guestVerifyCode(email.trim().toLowerCase(), code.replace(/\s/g, '')),
    );
  }

  /** The login link from the e-mail was opened: the guest is signed in with a confirmed address. */
  async useLoginLink(token: string): Promise<void> {
    this.adoptGuestSession(await this.api.guestSessionFromLink(token));
  }

  /** The order confirmation link was opened (`&k=`): it proves the address as well. */
  async sessionFromOrder(orderId: string, key: string): Promise<void> {
    if (this.tokens()) return; // HTL users don't need it
    this.adoptGuestSession(await this.api.guestSessionFromOrder(orderId, key));
  }

  private adoptGuestSession(session: { token: string; name: string; email: string }): void {
    const old = this.guestToken();
    if (old && old !== session.token) this.api.guestLogout(old).catch(() => undefined);
    const profile = { name: session.name, email: session.email };
    this.store(PROFILE_KEY, JSON.stringify(profile));
    this.store(GUEST_KEY, session.token);
    this.guestProfile.set(profile);
    this.guestToken.set(session.token);
    if (!this.tokens()) this.me.set(this.guestMe(profile));
  }

  private guestMe(p: GuestProfile): Me {
    return {
      authenticated: true,
      accountType: 'guest',
      name: p.name,
      email: p.email,
      isAdmin: false,
      canBuyStudentTicket: false,
    };
  }

  private dropGuestSession(): void {
    const token = this.guestToken();
    if (token) this.api.guestLogout(token).catch(() => undefined);
    this.remove(GUEST_KEY);
    this.guestToken.set(null);
  }

  private readProfile(): GuestProfile | null {
    try {
      const p = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null') as GuestProfile | null;
      return p && typeof p.name === 'string' && typeof p.email === 'string' ? p : null;
    } catch {
      return null;
    }
  }

  private store(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* in-memory only */
    }
  }

  private remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }

  private readGuestToken(): string | null {
    try {
      return localStorage.getItem(GUEST_KEY);
    } catch {
      return null;
    }
  }

  private endpoint(path: 'auth' | 'token' | 'logout'): string {
    return `${this.config.issuer()}/protocol/openid-connect/${path}`;
  }

  private get redirectUri(): string {
    return `${location.origin}/`;
  }

  /** App start: finish a login that just came back from Keycloak, or resume the stored session. */
  async init(): Promise<void> {
    const params = new URLSearchParams(location.search);
    if (params.has('code') || params.has('error')) {
      await this.completeLogin(params);
    } else if (this.tokens() && this.tokens()!.expiresAt <= Date.now() + 10_000) {
      await this.refresh();
    }
    if (this.tokens()) {
      this.scheduleRefresh();
      await this.loadMe();
    } else if (this.guestProfile()) {
      this.me.set(this.guestMe(this.guestProfile()!));
      // A stored code confirmation that the server no longer accepts is simply dropped.
      if (this.guestToken()) {
        const me = await this.api.me().catch(() => null);
        if (me && !me.authenticated) this.dropGuestSession();
      }
    }
  }

  /** Redirects to the Keycloak login; afterwards the app returns to `returnTo`. */
  async login(returnTo: string = location.hash || '#home'): Promise<void> {
    const verifier = randomString(48);
    const challenge = base64Url(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
    );
    const state = randomString(16);
    sessionStorage.setItem(
      PKCE_KEY,
      JSON.stringify({ verifier, state, returnTo } satisfies PendingLogin),
    );
    const url = new URL(this.endpoint('auth'));
    url.search = new URLSearchParams({
      client_id: this.config.clientId(),
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid profile email',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
    }).toString();
    this.redirect(url.toString());
  }

  /**
   * Logout: a guest account session ends on the server and here (the page stays); an HTL session
   * ends here and at Keycloak, which then returns to the start page.
   */
  logout(): void {
    if (!this.tokens()) {
      this.dropGuestSession();
      this.clear();
      return;
    }
    const idToken = this.tokens()?.idToken;
    this.clear();
    const url = new URL(this.endpoint('logout'));
    url.search = new URLSearchParams({
      client_id: this.config.clientId(),
      post_logout_redirect_uri: this.redirectUri,
      ...(idToken ? { id_token_hint: idToken } : {}),
    }).toString();
    this.redirect(url.toString());
  }

  /** Leaves the app for Keycloak (separate method so tests can observe it). */
  protected redirect(url: string): void {
    location.assign(url);
  }

  /** Token rejected by the backend: drop the local session (no redirect). */
  expire(): void {
    this.clear();
  }

  async loadMe(): Promise<void> {
    try {
      const me = await this.api.me();
      // The backend treats a stale or rejected token as "not logged in": drop it.
      if (this.tokens() && !me.authenticated) return this.clear();
      if (!this.tokens() && this.guestProfile())
        return this.me.set(this.guestMe(this.guestProfile()!));
      this.me.set(me);
    } catch {
      this.me.set(null);
    }
  }

  private async completeLogin(params: URLSearchParams): Promise<void> {
    const pending = read<PendingLogin>(PKCE_KEY);
    sessionStorage.removeItem(PKCE_KEY);
    // Remove ?code=…&state=… from the address bar and go back to where the login started.
    history.replaceState(
      null,
      '',
      `${location.pathname}${pending?.returnTo ?? location.hash ?? ''}`,
    );
    if (!pending || params.get('state') !== pending.state || !params.get('code')) return;
    try {
      // Signed in with HTL now: a previous guest name/e-mail no longer applies.
      this.dropGuestSession();
      this.remove(PROFILE_KEY);
      this.guestProfile.set(null);
      await this.requestTokens({
        grant_type: 'authorization_code',
        code: params.get('code')!,
        redirect_uri: this.redirectUri,
        code_verifier: pending.verifier,
      });
    } catch {
      this.clear();
    }
  }

  private async refresh(): Promise<void> {
    const refresh = this.tokens()?.refresh;
    if (!refresh) return this.clear();
    try {
      await this.requestTokens({ grant_type: 'refresh_token', refresh_token: refresh });
    } catch {
      this.clear();
    }
  }

  private async requestTokens(form: Record<string, string>): Promise<void> {
    const body = new URLSearchParams({ client_id: this.config.clientId(), ...form }).toString();
    const res = await firstValueFrom(
      this.http.post<TokenResponse>(this.endpoint('token'), body, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }),
    );
    const tokens: Tokens = {
      access: res.access_token,
      refresh: res.refresh_token ?? this.tokens()?.refresh,
      idToken: res.id_token ?? this.tokens()?.idToken,
      expiresAt: Date.now() + res.expires_in * 1000,
    };
    sessionStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
    this.tokens.set(tokens);
  }

  /** Renews the access token 30 s before it expires, as long as the tab is open. */
  private scheduleRefresh(): void {
    clearTimeout(this.refreshTimer);
    const t = this.tokens();
    if (!t?.refresh) return;
    this.refreshTimer = setTimeout(
      async () => {
        await this.refresh();
        if (this.tokens()) this.scheduleRefresh();
      },
      Math.max(5_000, t.expiresAt - Date.now() - 30_000),
    );
  }

  private clear(): void {
    clearTimeout(this.refreshTimer);
    sessionStorage.removeItem(TOKENS_KEY);
    this.remove(GUEST_KEY);
    this.remove(PROFILE_KEY);
    this.tokens.set(null);
    this.guestToken.set(null);
    this.guestProfile.set(null);
    this.me.set(null);
  }
}

/**
 * Sends the login with requests to our API: the Keycloak access token as Bearer, or the guest
 * account session as `X-Guest-Session`.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (!req.url.startsWith(`${base}/`)) return next(req);
  const auth = inject(AuthService);
  const token = auth.accessToken;
  const guest = auth.guestSession;
  const authed = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : guest && !req.headers.has('X-Guest-Session')
      ? req.clone({ setHeaders: { 'X-Guest-Session': guest } })
      : req;
  return next(authed).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 401) {
        const code = (err.error as { code?: string } | null)?.code;
        // A rejected HTL token (e.g. admin API) ends the HTL session; LOGIN_REQUIRED only means the
        // request needs a different login (student price) and must not log anyone out.
        if (token && code !== 'LOGIN_REQUIRED') auth.expire();
        // A guest session is over when "Meine Tickets" no longer accepts it.
        else if (guest && req.url.endsWith('/my-orders')) auth.expire();
      }
      return throwError(() => err);
    }),
  );
};
