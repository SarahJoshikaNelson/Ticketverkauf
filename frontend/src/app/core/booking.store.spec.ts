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

  it('limits the selection to six seats (on top of the tickets), also across tables', () => {
    booking.setStandingQty(1);
    booking.setHall(2);
    for (let i = 0; i < 4; i++) booking.changeTableSeats(4, 1);
    booking.setHall(1);
    for (let i = 0; i < 3; i++) booking.changeTableSeats(3, 1);
    expect(booking.draft().tables).toEqual([
      { hall: 2, table: 4, qty: 4 },
      { hall: 1, table: 3, qty: 2 },
    ]);
    expect(toast.message()).toBe('Pro Buchung sind bis zu 6 Sitzplätze möglich.');
    booking.changeTableSeats(3, -1);
    expect(booking.seatedQty()).toBe(5);
    expect(booking.total()).toBe(35 + 5 * 45);
    booking.changeTableSeats(3, -1);
    expect(booking.draft().tables).toEqual([{ hall: 2, table: 4, qty: 4 }]);
  });

  it('never chooses more seats at a table than are free there', () => {
    booking.setStandingQty(1);
    // Table 1 in hall 0: 8 seats, 2 taken by a sample order.
    for (let i = 0; i < 8; i++) booking.changeTableSeats(1, 1);
    expect(inventory.freeAt(0, 1)).toBe(6);
    expect(booking.seatsAt(1)).toBe(6);
  });

  describe('standard tickets and seats in one order', () => {
    it('starts empty: seats only after at least one standard ticket', () => {
      expect(booking.quantity()).toBe(0);
      expect(booking.selectionAvailable()).toBe(false);
      expect(booking.seatsLocked()).toBe(true);
      booking.changeTableSeats(4, 1);
      expect(booking.seatedQty()).toBe(0);
      expect(toast.message()).toContain('Wähle zuerst mindestens 1 Standard-Ticket');
      booking.setStandingQty(1);
      expect(booking.seatsLocked()).toBe(false);
      expect(booking.selectionAvailable()).toBe(true);
      booking.changeTableSeats(4, 1);
      expect(booking.seatedQty()).toBe(1);
      expect(booking.selectionAvailable()).toBe(true);
    });

    it('adds up both kinds live: subtotals and total', () => {
      booking.setStandingQty(2);
      booking.changeTableSeats(4, 1);
      booking.changeTableSeats(4, 1);
      expect(booking.quantity()).toBe(4);
      expect(booking.standingTotal()).toBe(2 * 35);
      expect(booking.seatedTotal()).toBe(2 * 45);
      expect(booking.total()).toBe(160);
      booking.setPrinted(true);
      // One printed card per person: the seats belong to the two standard tickets
      expect(booking.cards()).toBe(2);
      expect(booking.total()).toBe(160 + 2 * 1.5);
    });

    it('limits tickets and seats separately: up to 6 tickets plus up to 6 seats', () => {
      booking.setStandingQty(6);
      booking.changeTableSeats(4, 1);
      booking.changeTableSeats(4, 1);
      expect(booking.seatedQty()).toBe(2);
      booking.changeQty(1);
      expect(booking.draft().standingQty).toBe(6);
      expect(booking.maxStanding()).toBe(6);
      expect(booking.quantity()).toBe(8);
      expect(booking.selectionAvailable()).toBe(true);
    });

    it('edits the cart from the summary: fewer standard tickets, tables removed', () => {
      booking.setStandingQty(2);
      booking.changeTableSeats(4, 1);
      booking.changeTableSeats(4, 1);
      booking.setHall(1);
      booking.changeTableSeats(2, 1);
      booking.removeTable({ hall: 0, table: 4, qty: 2 });
      expect(booking.draft().tables).toEqual([{ hall: 1, table: 2, qty: 1 }]);
      // The last standard ticket stays while seats are in the cart
      booking.setStandingQty(0);
      expect(booking.draft().standingQty).toBe(1);
      expect(toast.message()).toContain('Entferne zuerst die Sitzplätze');
      expect(booking.quantity()).toBe(2);
      expect(booking.total()).toBe(35 + 45);
      booking.removeTable({ hall: 1, table: 2, qty: 1 });
      booking.setStandingQty(0);
      expect(booking.quantity()).toBe(0);
    });

    it('holds only the seats on "Weiter" and orders both kinds in one request', async () => {
      booking.setStandingQty(2);
      booking.changeTableSeats(4, 1);
      const going = booking.next();
      const hold = http.expectOne((r) => r.url.endsWith('/seats/hold'));
      expect(hold.request.body.tables).toEqual([{ hall: 0, table: 4, qty: 1 }]);
      hold.flush({ tables: [], holdExpiresAt: new Date(Date.now() + 600_000).toISOString() });
      await going;
      expect(booking.step()).toBe(2);

      booking.chooseGuest();
      booking.submitContact('Misch', 'misch@example.invalid', true);
      booking.setPrinted(false);
      void booking.placeOrder();
      const post = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/orders'));
      expect(post.request.body).toMatchObject({
        standingQty: 2,
        tables: [{ hall: 0, table: 4, qty: 1 }],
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

    // Only for a standard ticket: the seat surcharge is never discounted
    booking.setStandingQty(1);
    booking.changeTableSeats(4, 1);
    expect(booking.studentTicketActive()).toBe(true);
    expect(booking.total()).toBe(23 + 45);
    booking.changeTableSeats(4, -1);
    booking.setStandingQty(3);

    booking.submitContact('Anna Schülerin', 'if220001@htl-leonding.ac.at', true);
    booking.setPrinted(false);
    const placing = booking.placeOrder();
    const post = http.expectOne((r) => r.url.endsWith('/orders'));
    expect(post.request.body).toMatchObject({
      mode: 'student',
      standingQty: 3,
      tables: [],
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

  it('returns to the plan and reduces a table that filled up on a 409 from the server', async () => {
    booking.setStandingQty(1);
    booking.changeTableSeats(4, 1);
    booking.changeTableSeats(4, 1);
    booking.chooseGuest();
    booking.submitContact('Sitzgast', 'sitz@example.invalid', true);
    booking.setPrinted(true);
    // 1 ticket + 2 seats + 2 printed cards (the second seat gets a seat card of its own)
    expect(booking.total()).toBe(35 + 2 * 45 + 2 * 1.5);

    const placing = booking.placeOrder();
    const post = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/orders'));
    expect(post.request.headers.has('Idempotency-Key')).toBe(true);
    expect(post.request.body).toMatchObject({
      standingQty: 1,
      printed: true,
      tables: [{ hall: 0, table: 4, qty: 2 }],
    });
    post.flush(
      { code: 'SEAT_TAKEN', message: 'x', tables: [{ hall: 0, table: 4, qty: 1 }] },
      { status: 409, statusText: 'Conflict' },
    );
    await new Promise((resolve) => setTimeout(resolve));
    const taken = inventoryFor(seedOrders());
    for (let seat = 1; seat <= 7; seat++) taken.occupiedSeats.push({ hall: 0, table: 4, seat });
    http.expectOne((r) => r.url.endsWith('/inventory')).flush(taken);
    await placing;

    expect(booking.step()).toBe(1);
    expect(booking.draft().tables).toEqual([{ hall: 0, table: 4, qty: 1 }]);
    expect(booking.conflict()).toBe(
      'Oh, jemand war gerade eine Sekunde schneller! An Festsaal · Tisch 4 ist nur noch 1 Platz frei – wir haben deine Auswahl angepasst, bitte prüfe sie.',
    );

    // Changing the selection clears the hint.
    booking.changeTableSeats(4, -1);
    expect(booking.conflict()).toBeNull();
  });

  it('names every full table and switches to the hall of the first', async () => {
    booking.setStandingQty(1);
    booking.setHall(2);
    booking.changeTableSeats(3, 1);
    booking.changeTableSeats(3, 1);
    booking.setHall(1);
    booking.changeTableSeats(2, 1);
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
          tables: [
            { hall: 1, table: 2, qty: 0 },
            { hall: 2, table: 3, qty: 0 },
          ],
        },
        { status: 409, statusText: 'Conflict' },
      );
    await new Promise((resolve) => setTimeout(resolve));
    http.expectOne((r) => r.url.endsWith('/inventory')).flush(inventoryFor(seedOrders()));
    await placing;

    expect(booking.draft().tables).toEqual([]);
    expect(booking.draft().hall).toBe(2);
    expect(booking.conflict()).toBe(
      'Oh, jemand war gerade eine Sekunde schneller! An Gartensaal · Tisch 3 ist kein Platz mehr frei und an Spiegelsaal · Tisch 2 ist kein Platz mehr frei – wir haben deine Auswahl angepasst, bitte prüfe sie.',
    );
  });

  it('resends an identical booking with the same idempotency key, a changed one with a new key', async () => {
    booking.setStandingQty(1);
    booking.changeTableSeats(4, 1);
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
      booking.setStandingQty(1);
      booking.changeTableSeats(4, 1);
      booking.changeTableSeats(4, 1);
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
        tables: [{ hall: 0, table: 4, qty: 2 }],
      });
      expect(booking.busy()).toBe(true);
      const until = Date.now() + 10 * 60_000;
      req.flush({ tables: req.request.body.tables, holdExpiresAt: new Date(until).toISOString() });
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
      expect(booking.seatedQty()).toBe(2);
    });

    it('stays at the plan when the table filled up first, and reloads it', async () => {
      chooseSeats();
      const going = booking.next();
      http
        .expectOne(holdUrl)
        .flush(
          { code: 'SEAT_TAKEN', message: 'x', tables: [{ hall: 0, table: 4, qty: 1 }] },
          { status: 409, statusText: 'Conflict' },
        );
      await new Promise((resolve) => setTimeout(resolve));
      const taken = inventoryFor(seedOrders());
      for (let seat = 1; seat <= 7; seat++) taken.occupiedSeats.push({ hall: 0, table: 4, seat });
      http.expectOne((r) => r.url.endsWith('/inventory')).flush(taken);
      await going;
      expect(booking.step()).toBe(1);
      expect(booking.draft().tables).toEqual([{ hall: 0, table: 4, qty: 1 }]);
      expect(booking.conflict()).toBe(
        'Oh, jemand war gerade eine Sekunde schneller! An Festsaal · Tisch 4 ist nur noch 1 Platz frei – wir haben deine Auswahl angepasst, bitte prüfe sie.',
      );
      expect(booking.holdUntil()).toBeNull();
    });

    it('gives the seats back when the guest returns to the plan', async () => {
      chooseSeats();
      const going = booking.next();
      http
        .expectOne(holdUrl)
        .flush({ tables: [], holdExpiresAt: new Date(Date.now() + 600_000).toISOString() });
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
        .flush({ tables: [], holdExpiresAt: new Date(Date.now() + 600_000).toISOString() });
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
