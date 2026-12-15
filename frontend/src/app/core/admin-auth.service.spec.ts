import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  ADMIN_IDLE_MS,
  ADMIN_REFRESH_AFTER_MS,
  AdminAuthService,
  adminAuthInterceptor,
} from './admin-auth.service';
import { AdminStore } from './admin.store';
import { ApiService } from './api.service';
import { seedOrders } from './testing/seed-data';

const BASE = '/api';
const T0 = Date.parse('2026-12-14T19:00:00Z');
const MIN = 60_000;

describe('AdminAuthService', () => {
  let auth: AdminAuthService;
  let api: ApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([adminAuthInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AdminAuthService);
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    auth.logout();
    http
      .match(`${BASE}/admin/logout`)
      .forEach((r) => r.flush(null, { status: 204, statusText: 'No Content' }));
    http.verify();
    vi.useRealTimers();
  });

  async function login(): Promise<void> {
    const done = auth.login('geheim');
    const req = http.expectOne(`${BASE}/admin/login`);
    expect(req.request.body).toEqual({ password: 'geheim' });
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ token: 'tok-1', expiresAt: new Date(Date.now() + 30 * MIN).toISOString() });
    await done;
  }

  it('sends the token with admin requests only, and keeps it in sessionStorage', async () => {
    await login();
    expect(auth.authenticated()).toBe(true);
    expect(sessionStorage.getItem('ball-admin-token')).toContain('tok-1');

    const orders = api.adminOrders();
    const req = http.expectOne(`${BASE}/admin/orders`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-1');
    req.flush([]);
    await orders;

    void api.inventory();
    const pub = http.expectOne(`${BASE}/inventory`);
    expect(pub.request.headers.has('Authorization')).toBe(false);
    pub.flush({});
  });

  it('shows the password form again after a 401 and forgets the loaded orders', async () => {
    await login();
    const store = TestBed.inject(AdminStore);
    store.orders.set(seedOrders());
    TestBed.tick();

    const orders = api.adminOrders();
    http
      .expectOne(`${BASE}/admin/orders`)
      .flush(
        { code: 'UNAUTHORIZED', message: 'Bitte melde dich im Admin-Bereich an.' },
        { status: 401, statusText: 'Unauthorized' },
      );
    await expect(orders).rejects.toMatchObject({ status: 401 });
    expect(auth.authenticated()).toBe(false);
    expect(sessionStorage.getItem('ball-admin-token')).toBeNull();
    expect(auth.notice()).toContain('abgelaufen');
    TestBed.tick();
    expect(store.orders()).toEqual([]);
  });

  it('logs out automatically after 15 minutes without activity, also on the server', async () => {
    await login();
    auth.check(T0 + ADMIN_IDLE_MS - 1_000);
    expect(auth.authenticated()).toBe(true);
    auth.check(T0 + ADMIN_IDLE_MS);
    expect(auth.authenticated()).toBe(false);
    expect(sessionStorage.getItem('ball-admin-token')).toBeNull();
    expect(auth.notice()).toBe('Automatisch abgemeldet wegen Inaktivität.');
    const req = http.expectOne(`${BASE}/admin/logout`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-1');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('renews the JWT in the background while the admin is active', async () => {
    await login();
    vi.setSystemTime(T0 + 9 * MIN);
    document.dispatchEvent(new Event('keydown'));
    auth.check();
    http.expectNone(`${BASE}/admin/refresh`);

    vi.setSystemTime(T0 + ADMIN_REFRESH_AFTER_MS);
    auth.check();
    const req = http.expectOne(`${BASE}/admin/refresh`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-1');
    req.flush({ token: 'tok-2', expiresAt: new Date(Date.now() + 30 * MIN).toISOString() });
    await vi.waitFor(() => expect(auth.token).toBe('tok-2'));

    // Still working 25 minutes after login: the first token would be gone, the session is not.
    vi.setSystemTime(T0 + 25 * MIN);
    document.dispatchEvent(new Event('pointerdown'));
    auth.check();
    expect(auth.authenticated()).toBe(true);
    http.expectOne(`${BASE}/admin/refresh`).flush({
      token: 'tok-3',
      expiresAt: new Date(Date.now() + 30 * MIN).toISOString(),
    });
    await vi.waitFor(() => expect(auth.token).toBe('tok-3'));
  });

  it('does not renew an idle session and counts down to the auto-logout', async () => {
    await login();
    auth.check(T0 + 11 * MIN);
    http.expectNone(`${BASE}/admin/refresh`);
    expect(auth.remainingLabel()).toBe('Auto-Logout in 4 Min.');
    expect(auth.expiringSoon()).toBe(false);
    auth.check(T0 + 14 * MIN + 30_000);
    expect(auth.remainingLabel()).toBe('Auto-Logout in 30 s');
    expect(auth.expiringSoon()).toBe(true);
  });

  it('logs out on "Abmelden" and invalidates the token on the server', async () => {
    await login();
    auth.logout();
    expect(auth.authenticated()).toBe(false);
    const req = http.expectOne(`${BASE}/admin/logout`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok-1');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });
});
