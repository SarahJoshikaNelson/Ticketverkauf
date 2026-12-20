import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { BookingStore } from './booking.store';
import { InventoryStore } from './inventory.store';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';
import { inventoryFor, seedOrders } from './testing/seed-data';
import { ToastService } from './toast.service';

describe('BookingStore', () => {
  let booking: BookingStore;
  let inventory: InventoryStore;
  let http: HttpTestingController;
  let toast: ToastService;

  beforeEach(() => {
    sessionStorage.clear();
    window.scrollTo = () => {};
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    booking = TestBed.inject(BookingStore);
    inventory = TestBed.inject(InventoryStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
    inventory.data.set(inventoryFor(seedOrders()));
  });

  afterEach(() => http.verify());

  it('limits seat selection to six seats', () => {
    booking.setHall(2);
    for (let seat = 1; seat <= 7; seat++) booking.toggleSeat(4, seat);
    expect(booking.draft().seats.length).toBe(6);
    expect(toast.message()).toBe(
      'Pro Buchung sind bis zu 6 Tickets möglich (Standard-Tickets und Sitzplätze zusammen).',
    );
    booking.toggleSeat(4, 1);
    expect(booking.draft().seats.length).toBe(5);
    expect(booking.total()).toBe(225);
  });

  describe('standard tickets and seats in one order', () => {
    it('starts empty: "Weiter" needs at least one ticket of any kind', () => {
      expect(booking.quantity()).toBe(0);
      expect(booking.selectionAvailable()).toBe(false);
      booking.toggleSeat(4, 8);
      expect(booking.selectionAvailable()).toBe(true);
      booking.toggleSeat(4, 8);
      booking.setStandingQty(1);
      expect(booking.selectionAvailable()).toBe(true);
    });

    it('adds up both kinds live: subtotals and total', () => {
      booking.setStandingQty(2);
      booking.toggleSeat(4, 1);
      booking.toggleSeat(4, 2);
      expect(booking.quantity()).toBe(4);
      expect(booking.standingTotal()).toBe(2 * 35);
      expect(booking.seatedTotal()).toBe(2 * 45);
      expect(booking.total()).toBe(160);
      booking.setPrinted(true);
      expect(booking.total()).toBe(160 + 4 * 1.5);
    });

    it('shares the six-ticket limit between standard tickets and seats', () => {
      booking.setStandingQty(5);
      booking.toggleSeat(4, 1);
      booking.toggleSeat(4, 2);
      expect(booking.draft().seats.length).toBe(1);
      expect(toast.message()).toContain('Standard-Tickets und Sitzplätze zusammen');
      // With a seat in the cart, at most 5 standard tickets
      booking.changeQty(1);
      expect(booking.draft().standingQty).toBe(5);
      expect(booking.maxStanding()).toBe(5);
    });

    it('edits the cart from the summary: fewer standard tickets, single seats removed', () => {
      booking.setStandingQty(2);
      booking.toggleSeat(4, 1);
      booking.toggleSeat(4, 2);
      booking.removeSeat({ hall: 0, table: 4, seat: 1 });
      expect(booking.draft().seats).toEqual([{ hall: 0, table: 4, seat: 2 }]);
      booking.setStandingQty(0);
      expect(booking.quantity()).toBe(1);
      expect(booking.total()).toBe(45);
    });

    it('holds only the seats on "Weiter" and orders both kinds in one request', async () => {
      booking.setStandingQty(2);
      booking.toggleSeat(4, 5);
      const going = booking.next();
      const hold = http.expectOne((r) => r.url.endsWith('/seats/hold'));
      expect(hold.request.body.seats).toEqual([{ hall: 0, table: 4, seat: 5 }]);
      hold.flush({ seats: [], holdExpiresAt: new Date(Date.now() + 600_000).toISOString() });
      await going;
      expect(booking.step()).toBe(2);

      booking.chooseGuest();
      booking.submitContact('Misch', 'misch@example.invalid', true);
      booking.setPrinted(false);
      void booking.placeOrder();
      const post = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/orders'));
      expect(post.request.body).toMatchObject({
        standingQty: 2,
        seats: [{ hall: 0, table: 4, seat: 5 }],
        printed: false,
      });
      expect(post.request.body.type).toBeUndefined();
      post.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
      await new Promise((resolve) => setTimeout(resolve));
    });

    it('standard tickets only: no seat hold on "Weiter"', async () => {
      booking.setStandingQty(3);
      await booking.next();
      http.expectNone((r) => r.url.endsWith('/seats/hold'));
      expect(booking.step()).toBe(2);
    });
  });

  it('caps standing quantity by stock and blocks sold-out selections', () => {
    inventory.data.update((d) => ({ ...d!, standingReserved: 598 }));
    booking.changeQty(1);
    booking.changeQty(1);
    expect(booking.draft().standingQty).toBe(2);
    inventory.data.update((d) => ({ ...d!, standingReserved: 600 }));
    expect(booking.selectionAvailable()).toBe(false);
    booking.next();
    expect(booking.step()).toBe(1);
  });

  /** Simulates a finished Keycloak login (tokens + `GET me`). */
  function signIn(studentDiscountAvailable = true): void {
    const auth = TestBed.inject(AuthService);
    (auth as unknown as { tokens: { set(v: unknown): void } }).tokens.set({
      access: 'token',
      expiresAt: Date.now() + 300_000,
    });
    auth.me.set({
      authenticated: true,
      username: 'if220001',
      name: 'Anna Schülerin',
      email: 'if220001@htl-leonding.ac.at',
      isAdmin: false,
      canBuyStudentTicket: studentDiscountAvailable,
    });
    TestBed.tick();
  }

  it('requires the HTL login for student bookings and takes name and address from the account', () => {
    booking.chooseStudent();
    expect(booking.submitContact('Schüler', 'test@htl-leonding.ac.at', true)).toBe('login');
    signIn();
    expect(booking.draft().email).toBe('if220001@htl-leonding.ac.at');
    expect(booking.submitContact('Anna Schülerin', 'if220001@htl-leonding.ac.at', true)).toBe('ok');
    expect(booking.step()).toBe(3);
  });

  it('prices one standard ticket at the student price for a signed-in HTL account', async () => {
    signIn();
    booking.setStandingQty(1);
    booking.changeQty(2); // 3 tickets
    expect(booking.studentTicketActive()).toBe(true);
    expect(booking.total()).toBe(23 + 2 * 35);

    booking.setStudentDiscount(false);
    expect(booking.total()).toBe(3 * 35);
    booking.setStudentDiscount(true);

    // Only for standard tickets: seats alone get no discount
    booking.setStandingQty(0);
    booking.toggleSeat(4, 1);
    expect(booking.studentTicketActive()).toBe(false);
    expect(booking.total()).toBe(45);
    booking.toggleSeat(4, 1);
    booking.setStandingQty(3);

    booking.submitContact('Anna Schülerin', 'if220001@htl-leonding.ac.at', true);
    booking.setPrinted(false);
    const placing = booking.placeOrder();
    const post = http.expectOne((r) => r.url.endsWith('/orders'));
    expect(post.request.body).toMatchObject({
      mode: 'student',
      standingQty: 3,
      seats: [],
      studentDiscount: true,
    });
    expect(post.request.headers.get('Authorization')).toBeNull(); // the interceptor is not part of this test setup
    // Used meanwhile in another tab: back to the regular price, login state reloaded
    post.flush(
      {
        code: 'STUDENT_DISCOUNT_USED',
        message: 'Du hast dein vergünstigtes Schüler-Ticket bereits gebucht.',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await new Promise((resolve) => setTimeout(resolve));
    http
      .expectOne((r) => r.url.endsWith('/me'))
      .flush({
        authenticated: true,
        isAdmin: false,
        canBuyStudentTicket: false,
        email: 'if220001@htl-leonding.ac.at',
      });
    await placing;
    expect(booking.studentTicketActive()).toBe(false);
    expect(booking.total()).toBe(3 * 35);
    expect(toast.message()).toBe('Du hast dein vergünstigtes Schüler-Ticket bereits gebucht.');
  });

  it('shows the regular price without a login', () => {
    booking.setStandingQty(1);
    booking.changeQty(1);
    expect(booking.studentTicketActive()).toBe(false);
    expect(booking.total()).toBe(2 * 35);
  });

  it('returns to seat selection and drops taken seats on a 409 from the server', async () => {
    booking.toggleSeat(4, 1);
    booking.toggleSeat(4, 2);
    booking.chooseGuest();
    booking.submitContact('Sitzgast', 'sitz@example.invalid', true);
    booking.setPrinted(true);
    expect(booking.total()).toBe(93);

    const placing = booking.placeOrder();
    const post = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/orders'));
    expect(post.request.headers.has('Idempotency-Key')).toBe(true);
    expect(post.request.body).toMatchObject({
      standingQty: 0,
      printed: true,
      seats: [
        { hall: 0, table: 4, seat: 1 },
        { hall: 0, table: 4, seat: 2 },
      ],
    });
    post.flush(
      { code: 'SEAT_TAKEN', message: 'x', seats: [{ hall: 0, table: 4, seat: 1 }] },
      { status: 409, statusText: 'Conflict' },
    );

    // Right away, before the plan has reloaded: back at the plan, seat dropped and shown as taken.
    await new Promise((resolve) => setTimeout(resolve));
    expect(booking.step()).toBe(1);
    expect(booking.draft().seats).toEqual([{ hall: 0, table: 4, seat: 2 }]);
    expect(inventory.isOccupied({ hall: 0, table: 4, seat: 1 })).toBe(true);
    expect(booking.conflict()).toBe(
      'Oh, jemand war gerade eine Sekunde schneller! Festsaal · Tisch 4 · Platz 1 wurde soeben vergeben – bitte wähle einen anderen freien Platz aus.',
    );

    const taken = inventoryFor(seedOrders());
    taken.occupiedSeats.push({ hall: 0, table: 4, seat: 1 });
    http.expectOne((r) => r.url.endsWith('/inventory')).flush(taken);
    await placing;
    expect(booking.draft().seats).toEqual([{ hall: 0, table: 4, seat: 2 }]);

    // Picking another seat clears the hint.
    booking.toggleSeat(4, 3);
    expect(booking.conflict()).toBeNull();
  });

  it('names every lost seat and switches to their hall', async () => {
    booking.setHall(2);
    booking.toggleSeat(3, 5);
    booking.toggleSeat(3, 6);
    booking.setHall(0);
    booking.chooseGuest();
    booking.submitContact('Sitzgast', 'sitz@example.invalid', true);
    booking.setPrinted(false);

    const placing = booking.placeOrder();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush(
        {
          code: 'SEAT_TAKEN',
          message: 'x',
          seats: [
            { hall: 2, table: 3, seat: 5 },
            { hall: 2, table: 3, seat: 6 },
          ],
        },
        { status: 409, statusText: 'Conflict' },
      );
    await new Promise((resolve) => setTimeout(resolve));
    http.expectOne((r) => r.url.endsWith('/inventory')).flush(inventoryFor(seedOrders()));
    await placing;

    expect(booking.draft().seats).toEqual([]);
    expect(booking.draft().hall).toBe(2);
    expect(booking.conflict()).toBe(
      'Oh, jemand war gerade eine Sekunde schneller! Gartensaal · Tisch 3 · Platz 5 und Gartensaal · Tisch 3 · Platz 6 wurden soeben vergeben – bitte wähle andere freie Plätze aus.',
    );
  });

  it('resends an identical booking with the same idempotency key, a changed one with a new key', async () => {
    booking.toggleSeat(4, 3);
    booking.chooseGuest();
    booking.submitContact('Retry', 'retry@example.invalid', true);
    booking.setPrinted(false);

    let placing = booking.placeOrder();
    const first = http.expectOne((r) => r.url.endsWith('/orders'));
    first.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' }); // response lost
    await placing;

    placing = booking.placeOrder();
    const second = http.expectOne((r) => r.url.endsWith('/orders'));
    const key = first.request.headers.get('Idempotency-Key');
    expect(key).toBeTruthy();
    expect(second.request.headers.get('Idempotency-Key')).toBe(key);
    second.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    await placing;

    // Back to step 2 to fix a typo: a different request, so a different key.
    booking.submitContact('Retry Neu', 'retry@example.invalid', true);
    placing = booking.placeOrder();
    const third = http.expectOne((r) => r.url.endsWith('/orders'));
    expect(third.request.headers.get('Idempotency-Key')).not.toBe(key);
    third.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    await placing;
  });

  it('caps the quantity and explains when the last standard tickets went to someone else', async () => {
    booking.setStandingQty(1);
    booking.changeQty(3);
    booking.chooseGuest();
    booking.submitContact('Steher', 'steher@example.invalid', true);
    booking.setPrinted(false);
    expect(booking.quantity()).toBe(4);

    const placing = booking.placeOrder();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush(
        { code: 'STANDING_UNAVAILABLE', message: 'x' },
        { status: 409, statusText: 'Conflict' },
      );
    await new Promise((resolve) => setTimeout(resolve));
    const left = inventoryFor(seedOrders());
    left.standingReserved = left.standingCapacity - 2;
    http.expectOne((r) => r.url.endsWith('/inventory')).flush(left);
    await placing;

    expect(booking.step()).toBe(1);
    expect(booking.draft().standingQty).toBe(2);
    expect(booking.conflict()).toBe(
      'Oh, da war gerade jemand schneller! Es sind nur noch 2 Standard-Tickets verfügbar – bitte passe deine Anzahl an.',
    );
  });

  it('asks for the printed-ticket option before ordering', async () => {
    booking.setStandingQty(1);
    booking.chooseGuest();
    booking.submitContact('Gast', 'gast@example.invalid', true);
    await booking.placeOrder();
    http.expectNone((r) => r.url.endsWith('/orders'));
    expect(toast.message()).toBe('Bitte wähle, ob du zusätzlich gedruckte Ballkarten möchtest.');
    booking.setPrinted(false);
    expect(booking.printFee()).toBe(0);
    expect(booking.total()).toBe(35);
  });

  describe('seat hold on "Weiter"', () => {
    const holdUrl = (r: { url: string }) => r.url.endsWith('/seats/hold');
    const releaseUrl = (r: { url: string }) => r.url.endsWith('/seats/release');

    function chooseSeats(): void {
      booking.toggleSeat(4, 3);
      booking.toggleSeat(4, 4);
    }

    afterEach(() => vi.useRealTimers());

    it('holds the seats for 10 minutes, counts down and returns to the plan when time is up', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(Date.parse('2026-12-14T19:00:00Z'));
      chooseSeats();
      const going = booking.next();
      const req = http.expectOne(holdUrl);
      expect(req.request.body).toEqual({
        clientToken: sessionStorage.getItem('ball-client-token'),
        seats: [
          { hall: 0, table: 4, seat: 3 },
          { hall: 0, table: 4, seat: 4 },
        ],
      });
      expect(booking.busy()).toBe(true);
      const until = Date.now() + 10 * 60_000;
      req.flush({ seats: req.request.body.seats, holdExpiresAt: new Date(until).toISOString() });
      await going;

      expect(booking.step()).toBe(2);
      expect(booking.holdLabel()).toBe('10:00');
      booking.tick(until - 61_000);
      expect(booking.holdLabel()).toBe('01:01');

      booking.tick(until);
      expect(booking.step()).toBe(1);
      expect(booking.holdUntil()).toBeNull();
      expect(booking.conflict()).toContain('Platzreservierung ist abgelaufen');
      http.expectOne(releaseUrl).flush(null, { status: 204, statusText: 'No Content' });
      http.expectOne((r) => r.url.endsWith('/inventory')).flush(inventoryFor(seedOrders()));
      // The guest keeps the selection and can simply try "Weiter" again.
      expect(booking.draft().seats.length).toBe(2);
    });

    it('stays at the plan when someone else reserved a seat first, and reloads it', async () => {
      chooseSeats();
      const going = booking.next();
      http
        .expectOne(holdUrl)
        .flush(
          { code: 'SEAT_TAKEN', message: 'x', seats: [{ hall: 0, table: 4, seat: 4 }] },
          { status: 409, statusText: 'Conflict' },
        );
      await new Promise((resolve) => setTimeout(resolve));
      expect(booking.step()).toBe(1);
      expect(booking.draft().seats).toEqual([{ hall: 0, table: 4, seat: 3 }]);
      expect(inventory.isOccupied({ hall: 0, table: 4, seat: 4 })).toBe(true);
      expect(booking.conflict()).toBe(
        'Mindestens ein ausgewählter Platz wurde gerade von jemand anderem reserviert. Bitte wähle einen anderen freien Platz aus.',
      );
      const taken = inventoryFor(seedOrders());
      taken.occupiedSeats.push({ hall: 0, table: 4, seat: 4 });
      http.expectOne((r) => r.url.endsWith('/inventory')).flush(taken);
      await going;
      expect(booking.holdUntil()).toBeNull();
    });

    it('gives the seats back when the guest returns to the plan', async () => {
      chooseSeats();
      const going = booking.next();
      http
        .expectOne(holdUrl)
        .flush({ seats: [], holdExpiresAt: new Date(Date.now() + 600_000).toISOString() });
      await going;
      booking.back();
      expect(booking.step()).toBe(1);
      expect(booking.holdUntil()).toBeNull();
      expect(http.expectOne(releaseUrl).request.body).toEqual({
        clientToken: sessionStorage.getItem('ball-client-token'),
      });
    });

    it('sends the session token with the order and the seat plan request', async () => {
      chooseSeats();
      const going = booking.next();
      http
        .expectOne(holdUrl)
        .flush({ seats: [], holdExpiresAt: new Date(Date.now() + 600_000).toISOString() });
      await going;
      booking.chooseGuest();
      booking.submitContact('Sitzgast', 'sitz@example.invalid', true);
      booking.setPrinted(false);

      void booking.placeOrder();
      const post = http.expectOne((r) => r.url.endsWith('/orders'));
      const token = sessionStorage.getItem('ball-client-token');
      expect(token).toMatch(/^[0-9a-f-]{36}$/);
      expect(post.request.body.clientToken).toBe(token);
      post.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
      await new Promise((resolve) => setTimeout(resolve));

      void inventory.load();
      expect(
        http.expectOne((r) => r.url.endsWith('/inventory')).request.headers.get('Client-Token'),
      ).toBe(token);
    });
  });

  it('keeps the booking number and access token of a placed order for "Meine Tickets"', async () => {
    booking.setStandingQty(1);
    booking.chooseGuest();
    booking.submitContact('Gast', 'gast@example.invalid', true);
    booking.setPrinted(false);
    const placing = booking.placeOrder();
    http
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/orders'))
      .flush({
        ...seedOrders()[1],
        id: 'BALL-NEU00001',
        accessToken: 'tok-neu',
      });
    await new Promise((resolve) => setTimeout(resolve));
    http.expectOne((r) => r.url.endsWith('/inventory')).flush(inventoryFor(seedOrders()));
    await placing;
    const session = TestBed.inject(SessionService);
    expect(session.tokenFor('BALL-NEU00001')).toBe('tok-neu');
    // Bought without login: name + e-mail now sign the guest in (navbar, "Meine Tickets")
    expect(TestBed.inject(AuthService).loggedIn()).toBe(true);
    expect(session.user()).toMatchObject({
      name: seedOrders()[1].name,
      email: seedOrders()[1].email,
      accountType: 'guest',
    });
  });
});
