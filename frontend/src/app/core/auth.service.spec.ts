import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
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
});
