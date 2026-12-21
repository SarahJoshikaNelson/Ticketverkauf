import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { myOrders } from '../app.routes';
import { AuthService, authInterceptor } from '../core/auth.service';
import { Order } from '../core/models';
import { SessionService } from '../core/session.service';
import { seedOrders } from '../core/testing/seed-data';

describe('"Meine Tickets" after logout and a new guest login', () => {
  let http: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => http.verify());

  const route = (query: Record<string, string> = {}) =>
    ({ queryParamMap: convertToParamMap(query) }) as ActivatedRouteSnapshot;
  const run = (query: Record<string, string> = {}) =>
    TestBed.runInInjectionContext(() =>
      myOrders(route(query), {} as RouterStateSnapshot),
    ) as Promise<Order[] | null>;
  const order = (id: string, email: string): Order => ({
    ...seedOrders()[1],
    id,
    email,
    accessToken: 'tok-' + id,
  });

  it('shows the tickets bought in this browser again right away, without any code', async () => {
    const session = TestBed.inject(SessionService);
    // Bought as a guest, then logged out
    auth.continueAsGuest('Oma Huber', 'oma@example.invalid');
    session.trackOrder('BALL-AAAA0001', 'tok-BALL-AAAA0001');
    session.trackOrder('BALL-BBBB0002', 'tok-BALL-BBBB0002');
    auth.logout();
    expect(auth.loggedIn()).toBe(false);

    // Logs in again with the same e-mail (different spelling)
    auth.continueAsGuest('Oma Huber', ' OMA@Example.invalid ');
    const result = run();
    const req = http.expectOne((r) => r.url.endsWith('/orders/by-refs'));
    expect(req.request.body.map((r: { id: string }) => r.id)).toEqual([
      'BALL-AAAA0001',
      'BALL-BBBB0002',
    ]);
    req.flush([
      order('BALL-AAAA0001', 'oma@example.invalid'),
      order('BALL-BBBB0002', 'jemand@example.invalid'),
    ]);
    // Only the orders of this e-mail address
    expect((await result)!.map((o) => o.id)).toEqual(['BALL-AAAA0001']);
  });

  it('the login link from the e-mail loads every order of the address (any device)', async () => {
    const result = run({ login: 'link-token' });
    http
      .expectOne((r) => r.url.endsWith('/auth/guest/session'))
      .flush({
        token: 'sess-1',
        name: 'Oma Huber',
        email: 'oma@example.invalid',
        expiresAt: '2027-01-15T12:00:00+01:00',
      });
    await new Promise((resolve) => setTimeout(resolve));
    const mine = http.expectOne((r) => r.url.endsWith('/my-orders'));
    expect(mine.request.headers.get('X-Guest-Session')).toBe('sess-1');
    mine.flush([
      order('BALL-CCCC0003', 'oma@example.invalid'),
      order('BALL-DDDD0004', 'oma@example.invalid'),
    ]);
    expect((await result)!.length).toBe(2);
    expect(auth.guestVerified()).toBe(true);
  });
});
