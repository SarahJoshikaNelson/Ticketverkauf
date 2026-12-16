import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { BookingStore } from './booking.store';
import { InventoryStore } from './inventory.store';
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

  it('limits the selection to six seats, also across tables', () => {
    booking.setType('seated');
    booking.setHall(2);
    for (let i = 0; i < 4; i++) booking.changeTableSeats(4, 1);
    booking.setHall(1);
    for (let i = 0; i < 3; i++) booking.changeTableSeats(3, 1);
    expect(booking.draft().tables).toEqual([
      { hall: 2, table: 4, qty: 4 },
      { hall: 1, table: 3, qty: 2 },
    ]);
    expect(toast.message()).toBe('Du kannst bis zu 6 Sitzplätze pro Buchung wählen.');
    booking.changeTableSeats(3, -1);
    expect(booking.quantity()).toBe(5);
    expect(booking.total()).toBe(225);
    booking.changeTableSeats(3, -1);
    expect(booking.draft().tables).toEqual([{ hall: 2, table: 4, qty: 4 }]);
  });

  it('never chooses more seats at a table than are free there', () => {
    booking.setType('seated');
    // Table 1 in hall 0: 8 seats, 2 taken by a sample order.
    for (let i = 0; i < 8; i++) booking.changeTableSeats(1, 1);
    expect(inventory.freeAt(0, 1)).toBe(6);
    expect(booking.seatsAt(1)).toBe(6);
  });

  it('caps standing quantity by stock and blocks sold-out selections', () => {
    inventory.data.update((d) => ({ ...d!, standingReserved: 598 }));
    booking.changeQty(1);
    booking.changeQty(1);
    expect(booking.draft().qty).toBe(2);
    inventory.data.update((d) => ({ ...d!, standingReserved: 600 }));
    expect(booking.selectionAvailable()).toBe(false);
    booking.next();
    expect(booking.step()).toBe(1);
  });

  it('requires a confirmed login for student bookings', () => {
    booking.chooseStudent();
    expect(booking.submitContact('Schüler', 'test@htl-leonding.ac.at', true)).toBe('login');
    TestBed.inject(SessionService).setUser({ name: 'Schüler', email: 'test@htl-leonding.ac.at' });
    expect(booking.submitContact('Schüler', 'test@htl-leonding.ac.at', true)).toBe('ok');
    expect(booking.step()).toBe(3);
  });

  it('returns to the plan and reduces a table that filled up on a 409 from the server', async () => {
    booking.setType('seated');
    booking.changeTableSeats(4, 1);
    booking.changeTableSeats(4, 1);
    booking.chooseGuest();
    booking.submitContact('Sitzgast', 'sitz@example.invalid', true);
    booking.setPrinted(true);
    expect(booking.total()).toBe(93);

    const placing = booking.placeOrder();
    const post = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/orders'));
    expect(post.request.headers.has('Idempotency-Key')).toBe(true);
    expect(post.request.body).toMatchObject({
      type: 'seated',
      qty: 2,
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
    booking.setType('seated');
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
    booking.setType('seated');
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
    booking.setType('standing');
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
    expect(booking.draft().qty).toBe(2);
    expect(booking.conflict()).toBe(
      'Oh, da war gerade jemand schneller! Es sind nur noch 2 Standard-Tickets verfügbar – bitte passe deine Anzahl an.',
    );
  });

  it('asks for the printed-ticket option before ordering', async () => {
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
      booking.setType('seated');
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
      expect(booking.quantity()).toBe(2);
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
});
