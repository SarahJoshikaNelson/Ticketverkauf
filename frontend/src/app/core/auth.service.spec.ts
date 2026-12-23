import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApiService } from './api.service';
import { AuthService, authInterceptor } from './auth.service';
import { ConfigStore } from './config.store';

const ISSUER = 'https://auth-dev.htl-leonding.ac.at/realms/htl-leonding';
const CLIENT = 'maturaball-ticketverwaltung-frontend';

describe('AuthService (Keycloak, Authorization Code + PKCE)', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let redirects: string[];

  beforeEach(() => {
    sessionStorage.clear();
    history.replaceState(null, '', '/');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(ConfigStore).data.set({
      presaleStatus: 'ACTIVE',
      supportEmail: 'x@example.invalid',
      paymentDeadlineDays: 7,
      keycloakIssuer: ISSUER,
      keycloakClientId: CLIENT,
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    redirects = [];
    vi.spyOn(auth as unknown as { redirect(url: string): void }, 'redirect').mockImplementation(
      (url: string) => {
        redirects.push(url);
      },
    );
  });

  afterEach(() => http.verify());

  async function sha256Url(text: string): Promise<string> {
    const hash = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)),
    );
    let s = '';
    hash.forEach((b) => (s += String.fromCharCode(b)));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  it('starts the login with PKCE S256 at the HTL Keycloak', async () => {
    await auth.login('#tickets');
    const url = new URL(redirects[0]);
    expect(`${url.origin}${url.pathname}`).toBe(`${ISSUER}/protocol/openid-connect/auth`);
    expect(url.searchParams.get('client_id')).toBe(CLIENT);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(`${location.origin}/`);
    const pending = JSON.parse(sessionStorage.getItem('ball-oidc-pkce')!);
    expect(pending.returnTo).toBe('#tickets');
    expect(url.searchParams.get('state')).toBe(pending.state);
    expect(url.searchParams.get('code_challenge')).toBe(await sha256Url(pending.verifier));
  });

  it('exchanges the code, cleans the address bar and loads the login state', async () => {
    sessionStorage.setItem(
      'ball-oidc-pkce',
      JSON.stringify({ verifier: 'v'.repeat(64), state: 'S1', returnTo: '#admin' }),
    );
    history.replaceState(null, '', '/?state=S1&code=CODE123');

    const init = auth.init();
    const token = http.expectOne(`${ISSUER}/protocol/openid-connect/token`);
    const form = new URLSearchParams(token.request.body);
    expect(form.get('grant_type')).toBe('authorization_code');
    expect(form.get('code')).toBe('CODE123');
    expect(form.get('code_verifier')).toBe('v'.repeat(64));
    expect(form.get('client_id')).toBe(CLIENT);
    token.flush({ access_token: 'AT', refresh_token: 'RT', id_token: 'IT', expires_in: 300 });
    await new Promise((resolve) => setTimeout(resolve));

    const me = http.expectOne((r) => r.url.endsWith('/me'));
    expect(me.request.headers.get('Authorization')).toBe('Bearer AT');
    me.flush({
      authenticated: true,
      isAdmin: true,
      canBuyStudentTicket: true,
      email: 'a@htl-leonding.ac.at',
    });
    await init;

    expect(location.search).toBe('');
    expect(location.hash).toBe('#admin');
    expect(auth.loggedIn()).toBe(true);
    expect(auth.isAdmin()).toBe(true);
  });

  it('ignores a callback with a wrong state', async () => {
    sessionStorage.setItem(
      'ball-oidc-pkce',
      JSON.stringify({ verifier: 'v'.repeat(64), state: 'S1', returnTo: '#home' }),
    );
    history.replaceState(null, '', '/?state=FALSCH&code=CODE123');
    await auth.init();
    http.expectNone(`${ISSUER}/protocol/openid-connect/token`);
    expect(auth.loggedIn()).toBe(false);
  });

  it('isScanner needs an HTL login and me.isScanner', () => {
    const me = { authenticated: true, isAdmin: false, canBuyStudentTicket: false };
    auth.me.set({ ...me, isScanner: true });
    expect(auth.isScanner()).toBe(false);
    (auth as unknown as { tokens: { set(v: unknown): void } }).tokens.set({
      access: 'AT',
      expiresAt: Date.now() + 300_000,
    });
    expect(auth.isScanner()).toBe(true);
    auth.me.set(me);
    expect(auth.isScanner()).toBe(false);
  });

  it('isScanner is false for guests', () => {
    auth.continueAsGuest('Oma Huber', 'oma@example.invalid');
    expect(auth.isScanner()).toBe(false);
  });

  it('sends the token to our API only, and a 401 ends the local session', async () => {
    (auth as unknown as { tokens: { set(v: unknown): void } }).tokens.set({
      access: 'AT',
      idToken: 'IT',
      expiresAt: Date.now() + 300_000,
    });
    const api = TestBed.inject(ApiService);

    const orders = api.adminOrders();
    const req = http.expectOne((r) => r.url.endsWith('/admin/orders'));
    expect(req.request.headers.get('Authorization')).toBe('Bearer AT');
    req.flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(orders).rejects.toMatchObject({ status: 401 });
    expect(auth.loggedIn()).toBe(false);
  });

  it('logs out at Keycloak and returns to the app', () => {
    (auth as unknown as { tokens: { set(v: unknown): void } }).tokens.set({
      access: 'AT',
      idToken: 'IT',
      expiresAt: Date.now() + 300_000,
    });
    auth.logout();
    const url = new URL(redirects[0]);
    expect(`${url.origin}${url.pathname}`).toBe(`${ISSUER}/protocol/openid-connect/logout`);
    expect(url.searchParams.get('id_token_hint')).toBe('IT');
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe(`${location.origin}/`);
    expect(auth.loggedIn()).toBe(false);
  });

  it('drops a stale token when the backend answers as for a guest, so the shop keeps working', async () => {
    (auth as unknown as { tokens: { set(v: unknown): void } }).tokens.set({
      access: 'OLD',
      expiresAt: Date.now() + 300_000,
    });
    const loading = auth.loadMe();
    const me = http.expectOne((r) => r.url.endsWith('/me'));
    expect(me.request.headers.get('Authorization')).toBe('Bearer OLD');
    me.flush({ authenticated: false, isAdmin: false, canBuyStudentTicket: false });
    await loading;
    expect(auth.loggedIn()).toBe(false);
    expect(auth.accessToken).toBeNull();
  });

  it('the login link from the e-mail signs a guest in with a confirmed address', async () => {
    const using = auth.useLoginLink('link-token');
    const req = http.expectOne((r) => r.url.endsWith('/auth/guest/session'));
    expect(req.request.body).toEqual({ token: 'link-token' });
    req.flush({
      token: 'sess-9',
      name: 'Oma Huber',
      email: 'oma@example.invalid',
      expiresAt: '2027-01-15T12:00:00+01:00',
    });
    await using;
    expect(auth.loggedIn()).toBe(true);
    expect(auth.guestVerified()).toBe(true);
    expect(auth.me()).toMatchObject({
      authenticated: true,
      accountType: 'guest',
      name: 'Oma Huber',
      email: 'oma@example.invalid',
    });
    expect(auth.guestSession).toBe('sess-9');
  });

  describe('token renewal', () => {
    const TOKEN_URL = `${ISSUER}/protocol/openid-connect/token`;
    const NEW_TOKENS = { access_token: 'AT2', refresh_token: 'RT2', expires_in: 300 };
    const ME = { authenticated: true, isAdmin: false, canBuyStudentTicket: false };

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
      auth.expire(); // stops the refresh timer
      vi.useRealTimers();
    });

    function setTokens(lifetimeMs: number) {
      (auth as unknown as { tokens: { set(v: unknown): void } }).tokens.set({
        access: 'AT',
        refresh: 'RT',
        expiresAt: Date.now() + lifetimeMs,
      });
    }

    /** Resumes a stored session whose access token is still valid for `lifetimeMs`. */
    async function start(lifetimeMs: number) {
      setTokens(lifetimeMs);
      const init = auth.init();
      http.expectOne((r) => r.url.endsWith('/me')).flush(ME);
      await init;
    }

    it.each([
      ['no connection', (r: TestRequest) => r.error(new ProgressEvent('error'))],
      ['503', (r: TestRequest) => r.flush(null, { status: 503, statusText: 'Unavailable' })],
    ])('%s keeps the session and tries again a few seconds later', async (_, fail) => {
      await start(60_000);
      await vi.advanceTimersByTimeAsync(30_000);
      fail(http.expectOne(TOKEN_URL));
      await vi.advanceTimersByTimeAsync(4_900);
      http.expectNone(TOKEN_URL);
      expect(auth.accessToken).toBe('AT');

      await vi.advanceTimersByTimeAsync(100);
      http.expectOne(TOKEN_URL).flush(NEW_TOKENS);
      await vi.advanceTimersByTimeAsync(0);
      expect(auth.accessToken).toBe('AT2');
      expect(auth.me()?.authenticated).toBe(true);
    });

    it('a renewal without an answer is given up and tried again', async () => {
      await start(60_000);
      await vi.advanceTimersByTimeAsync(30_000);
      const hanging = http.expectOne(TOKEN_URL);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(hanging.cancelled).toBe(true);
      expect(auth.accessToken).toBe('AT');
      await vi.advanceTimersByTimeAsync(5_000);
      http.expectOne(TOKEN_URL).flush(NEW_TOKENS);
      await vi.advanceTimersByTimeAsync(0);
      expect(auth.accessToken).toBe('AT2');
    });

    it('invalid_grant ends the session and stops trying', async () => {
      await start(60_000);
      await vi.advanceTimersByTimeAsync(30_000);
      http
        .expectOne(TOKEN_URL)
        .flush({ error: 'invalid_grant' }, { status: 400, statusText: 'Bad Request' });
      await vi.advanceTimersByTimeAsync(60_000);
      http.expectNone(TOKEN_URL);
      expect(auth.loggedIn()).toBe(false);
      expect(auth.me()).toBeNull();
    });

    it('app start offline with an expired token keeps it and signs in once Keycloak answers', async () => {
      setTokens(-1_000);
      const init = auth.init();
      http.expectOne(TOKEN_URL).error(new ProgressEvent('error'));
      await init;
      // GET me with the expired token would answer "guest" and end the session.
      http.expectNone((r) => r.url.endsWith('/me'));
      expect(auth.accessToken).toBe('AT');
      expect(auth.me()).toBeNull();

      await vi.advanceTimersByTimeAsync(5_000);
      http.expectOne(TOKEN_URL).flush(NEW_TOKENS);
      await vi.advanceTimersByTimeAsync(0);
      const me = http.expectOne((r) => r.url.endsWith('/me'));
      expect(me.request.headers.get('Authorization')).toBe('Bearer AT2');
      me.flush(ME);
      await vi.advanceTimersByTimeAsync(0);
      expect(auth.me()?.authenticated).toBe(true);
    });

    it('two callers share one refresh request', async () => {
      setTokens(5_000);
      const both = Promise.all([auth.ensureFreshToken(), auth.ensureFreshToken()]);
      const req = http.expectOne(TOKEN_URL);
      expect(new URLSearchParams(req.request.body).get('refresh_token')).toBe('RT');
      req.flush(NEW_TOKENS);
      expect(await both).toEqual([true, true]);
      expect(auth.accessToken).toBe('AT2');
    });

    it('a token that is valid long enough is not renewed', async () => {
      setTokens(60_000);
      expect(await auth.ensureFreshToken()).toBe(true);
      http.expectNone(TOKEN_URL);
    });

    it('a late rejection does not sign out a guest who continued after the session ended', async () => {
      setTokens(-1_000);
      const fresh = auth.ensureFreshToken();
      auth.expire();
      auth.continueAsGuest('Oma Huber', 'oma@example.invalid');
      http
        .expectOne(TOKEN_URL)
        .flush({ error: 'invalid_grant' }, { status: 400, statusText: 'Bad Request' });
      await fresh;
      expect(auth.loggedIn()).toBe(true);
      expect(auth.me()).toMatchObject({ accountType: 'guest', email: 'oma@example.invalid' });
    });

    it('an answer after the session ended does not bring it back', async () => {
      setTokens(-1_000);
      const fresh = auth.ensureFreshToken();
      auth.expire();
      http.expectOne(TOKEN_URL).flush(NEW_TOKENS);
      await fresh;
      expect(auth.loggedIn()).toBe(false);
      expect(sessionStorage.getItem('ball-oidc-tokens')).toBeNull();
    });
  });
});
