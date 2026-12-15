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

  it('limits seat selection to six seats', () => {
    booking.setType('seated');
    booking.setHall(2);
    for (let seat = 1; seat <= 7; seat++) booking.toggleSeat(4, seat);
    expect(booking.draft().seats.length).toBe(6);
    expect(toast.message()).toBe('Du kannst bis zu 6 Sitzplätze pro Buchung wählen.');
    booking.toggleSeat(4, 1);
    expect(booking.draft().seats.length).toBe(5);
    expect(booking.total()).toBe(225);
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

  it('returns to seat selection and drops taken seats on a 409 from the server', async () => {
    booking.setType('seated');
    booking.toggleSeat(4, 1);
    booking.toggleSeat(4, 2);
    booking.chooseGuest();
    booking.submitContact('Sitzgast', 'sitz@example.invalid', true);
    booking.setPrinted(true);
    expect(booking.total()).toBe(93);

    const placing = booking.placeOrder();
    const post = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/orders'));
    expect(post.request.headers.has('Idempotency-Key')).toBe(true);
    expect(post.request.body).toMatchObject({ type: 'seated', qty: 2, printed: true, seats: [{ hall: 0, table: 4, seat: 1 }, { hall: 0, table: 4, seat: 2 }] });
    post.flush({ code: 'SEAT_TAKEN', message: 'x', seats: [{ hall: 0, table: 4, seat: 1 }] }, { status: 409, statusText: 'Conflict' });

    await new Promise((resolve) => setTimeout(resolve));
    const taken = inventoryFor(seedOrders());
    taken.occupiedSeats.push({ hall: 0, table: 4, seat: 1 });
    http.expectOne((r) => r.url.endsWith('/inventory')).flush(taken);
    await placing;

    expect(booking.step()).toBe(1);
    expect(booking.draft().seats).toEqual([{ hall: 0, table: 4, seat: 2 }]);
    expect(toast.message()).toBe('Ein Platz ist inzwischen belegt. Bitte prüfe deine Auswahl.');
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
});
