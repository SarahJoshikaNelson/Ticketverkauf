import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { VorballAvailability, VorballOrder } from './models';
import { ToastService } from './toast.service';
import { VorballStore } from './vorball.store';

describe('VorballStore (Vorball am Empire)', () => {
  let store: VorballStore;
  let http: HttpTestingController;

  const availability = (event = 1000, season = 500): VorballAvailability => ({
    date: '2027-02-27',
    venue: 'Empire',
    maxPerOrder: 10,
    paymentDeadlineDays: 7,
    categories: [
      {
        type: 'event',
        name: 'Vorball-Ticket',
        description: 'Eintritt',
        price: 8,
        capacity: 1000,
        reserved: 1000 - event,
        remaining: event,
      },
      {
        type: 'season',
        name: 'Empire-Saison-Ticket',
        description: '1× Eintritt',
        price: 10,
        capacity: 500,
        reserved: 500 - season,
        remaining: season,
      },
    ],
  });

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    store = TestBed.inject(VorballStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function load(a: VorballAvailability): Promise<void> {
    const done = store.load();
    http.expectOne((r) => r.url.endsWith('/vorball/availability')).flush(a);
    await done;
  }

  async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  }

  it('shows the event date and keeps each counter within its own stock and the order limit', async () => {
    await load(availability(2, 500));
    expect(store.dayMonth()).toBe('27.02.');
    store.change('event', 5);
    expect(store.qty().event).toBe(2); // only 2 Vorball-Tickets left
    store.change('season', 20);
    expect(store.qty().season).toBe(8); // 10 per order in total
    expect(store.total()).toBe(2 * 8 + 8 * 10);
    store.change('season', -3);
    expect(store.max('event')).toBe(2);
  });

  it('sends quantities only (no prices) and keeps the confirmation across a reload', async () => {
    await load(availability());
    store.change('event', 2);
    store.change('season', 1);
    const done = store.placeOrder(' Vera ', 'Vorball', 'Vera@Example.invalid', true);
    const req = http.expectOne((r) => r.url.endsWith('/vorball/orders'));
    expect(req.request.body).toEqual({
      firstName: 'Vera',
      lastName: 'Vorball',
      email: 'vera@example.invalid',
      quantityEvent: 2,
      quantitySeason: 1,
      consent: true,
    });
    expect(req.request.headers.get('Idempotency-Key')).toBeTruthy();
    const order = {
      id: 'VORBALL-2026-ABC234',
      firstName: 'Vera',
      lastName: 'Vorball',
      email: 'vera@example.invalid',
      quantityEvent: 2,
      quantitySeason: 1,
      unitPriceEvent: 8,
      unitPriceSeason: 10,
      totalAmount: 26,
      status: 'awaiting_payment',
      pickedUp: false,
      createdAt: '2026-12-23T10:00:00+01:00',
    } as VorballOrder;
    req.flush(order);
    await done;
    await flushMicrotasks();
    http.expectOne((r) => r.url.endsWith('/vorball/availability')).flush(availability(998, 499));
    await flushMicrotasks();

    expect(store.lastOrder()?.id).toBe('VORBALL-2026-ABC234');
    expect(store.quantity()).toBe(0);
    expect(JSON.parse(sessionStorage.getItem('ball-vorball-last-order')!).id).toBe(
      'VORBALL-2026-ABC234',
    );
    store.newOrder();
    expect(store.lastOrder()).toBeNull();
    expect(sessionStorage.getItem('ball-vorball-last-order')).toBeNull();
  });

  it('a gratis link fixes the order to 1 free Vorball-Ticket for the invited address', async () => {
    const resolving = store.resolve('gratis-token');
    http.expectOne((r) => r.url.endsWith('/vorball/availability')).flush(availability());
    await flushMicrotasks();
    http
      .expectOne((r) => r.url.endsWith('/vorball/gratis/validate'))
      .flush({ valid: true, email: 'matura@example.invalid', used: false });
    await resolving;

    expect(store.gratis()).toBe(true);
    expect(store.qty()).toEqual({ event: 1, season: 0 });
    expect(store.total()).toBe(0);
    store.change('event', 1); // fixed while the link is active
    expect(store.quantity()).toBe(1);
    expect(sessionStorage.getItem('ball-vorball-gratis')).toBe('gratis-token');

    const done = store.placeOrder('Mia', 'Matura', 'egal@example.invalid', true);
    const req = http.expectOne((r) => r.url.endsWith('/vorball/orders'));
    expect(req.request.body).toEqual({
      firstName: 'Mia',
      lastName: 'Matura',
      email: 'matura@example.invalid',
      quantityEvent: 1,
      quantitySeason: 0,
      consent: true,
      gratisToken: 'gratis-token',
    });
    req.flush({
      id: 'VORBALL-2026-FREE22',
      firstName: 'Mia',
      lastName: 'Matura',
      email: 'matura@example.invalid',
      quantityEvent: 1,
      quantitySeason: 0,
      unitPriceEvent: 0,
      unitPriceSeason: 10,
      totalAmount: 0,
      status: 'paid',
      paymentMethod: 'free',
      pickedUp: false,
      createdAt: '2026-12-27T10:00:00+01:00',
    } as VorballOrder);
    await done;
    await flushMicrotasks();
    http.expectOne((r) => r.url.endsWith('/vorball/availability')).flush(availability(999));
    await flushMicrotasks();

    // Used up: the next order is a normal one.
    expect(store.gratis()).toBe(false);
    expect(sessionStorage.getItem('ball-vorball-gratis')).toBeNull();
  });

  it('a used gratis link is explained and forgotten', async () => {
    const resolving = store.resolve('alt');
    http.expectOne((r) => r.url.endsWith('/vorball/availability')).flush(availability());
    await flushMicrotasks();
    http
      .expectOne((r) => r.url.endsWith('/vorball/gratis/validate'))
      .flush({ valid: false, used: true });
    await resolving;
    expect(store.gratis()).toBe(false);
    expect(store.gratisError()).toContain('bereits');
  });

  it('explains a sold-out category and reduces the selection to what is left', async () => {
    await load(availability(5, 500));
    store.change('event', 5);
    const done = store.placeOrder('Vera', 'Vorball', 'v@example.invalid', true);
    http
      .expectOne((r) => r.url.endsWith('/vorball/orders'))
      .flush(
        { code: 'VORBALL_SOLD_OUT', message: 'Vorball-Ticket nur noch 1.' },
        { status: 409, statusText: 'Conflict' },
      );
    await flushMicrotasks();
    http.expectOne((r) => r.url.endsWith('/vorball/availability')).flush(availability(1, 500));
    await done;
    expect(store.conflict()).toBe('Vorball-Ticket nur noch 1.');
    expect(store.qty().event).toBe(1);
    expect(store.lastOrder()).toBeNull();
    expect(TestBed.inject(ToastService)).toBeTruthy();
  });
});
