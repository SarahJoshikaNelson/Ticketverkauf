import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService, authInterceptor } from '../core/auth.service';
import { InventoryStore } from '../core/inventory.store';
import { ModalService } from '../core/modal.service';
import { Order } from '../core/models';
import { inventoryFor, seedOrders } from '../core/testing/seed-data';
import { AccountPage } from './account.page';

describe('Meine Tickets', () => {
  let http: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [AccountPage],
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    TestBed.inject(InventoryStore).data.set(inventoryFor(seedOrders()));
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => http.verify());

  const order = (id: string, extra: Partial<Order> = {}): Order => ({
    ...seedOrders()[1],
    id,
    accessToken: 'tok-' + id,
    ...extra,
  });

  function render(orders: Order[]) {
    const fixture = TestBed.createComponent(AccountPage);
    fixture.componentRef.setInput('orders', orders);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const flush = () => new Promise((resolve) => setTimeout(resolve));

  it('without a login: just a Login prompt (no lookup box)', () => {
    const { el } = render([]);
    expect(el.querySelector('.lookup-form')).toBeNull();
    expect(el.textContent).toContain('Du bist nicht angemeldet');
    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent!.trim() === 'Login')!
      .click();
    expect(TestBed.inject(ModalService).state()?.kind).toBe('login');
  });

  it("an unconfirmed guest gets the login code automatically and sees this browser's orders at once", async () => {
    auth.continueAsGuest('Oma Huber', 'oma@example.invalid');
    const { fixture, el } = render([
      order('BALL-AAAA0001', { status: 'paid', email: 'oma@example.invalid' }),
    ]);
    TestBed.tick();
    await fixture.whenStable();
    const link = http.expectOne((r) => r.url.endsWith('/auth/guest/link'));
    expect(link.request.body).toEqual({ name: 'Oma Huber', email: 'oma@example.invalid' });
    link.flush(null, { status: 204, statusText: 'No Content' });
    await flush();
    fixture.detectChanges();

    expect(el.querySelector('.code-panel')!.textContent).toContain(
      'Wir haben einen 6-stelligen Code an',
    );
    expect(el.querySelector('input[name=code]')).not.toBeNull();
    expect(el.querySelectorAll('.order-card').length).toBe(1);
    expect(el.textContent).not.toContain('Du hast noch keine Tickets');

    // Typing the code confirms the address and loads all its orders
    const form = el.querySelector<HTMLFormElement>('.account-code-form')!;
    (form.elements.namedItem('code') as HTMLInputElement).value = '123456';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    http
      .expectOne((r) => r.url.endsWith('/auth/guest/verify'))
      .flush({ token: 'S', name: 'Oma Huber', email: 'oma@example.invalid', expiresAt: 'x' });
    await flush();
    http
      .expectOne((r) => r.url.endsWith('/my-orders'))
      .flush([
        order('BALL-AAAA0001', { status: 'paid', email: 'oma@example.invalid' }),
        order('BALL-AAAA0002', { email: 'oma@example.invalid' }),
      ]);
    await flush();
    fixture.detectChanges();
    expect(el.querySelector('.code-panel')).toBeNull();
    expect(el.querySelectorAll('.order-card').length).toBe(2);

    // Opening the page again in this tab does not send another mail
    render([]);
    TestBed.tick();
    http.expectNone((r) => r.url.endsWith('/auth/guest/link'));
  });

  it('confirmed (or HTL) with no orders in the database: "Du hast noch keine Tickets" + "Jetzt Tickets sichern"', () => {
    auth.continueAsGuest('Oma Huber', 'oma@example.invalid');
    (auth as unknown as { guestToken: { set(v: unknown): void } }).guestToken.set('sess-1');
    const { el } = render([]);
    expect(el.querySelector('.code-panel')).toBeNull();
    expect(el.textContent).toContain('Du hast noch keine Tickets.');
    expect(el.querySelector('.empty a.button')!.textContent!.trim()).toBe('Jetzt Tickets sichern');
  });

  it('confirmed: all orders of the address with links to tickets and QR codes', () => {
    auth.continueAsGuest('Oma Huber', 'oma@example.invalid');
    (auth as unknown as { guestToken: { set(v: unknown): void } }).guestToken.set('sess-1');
    const { el } = render([order('BALL-AAAA0001', { status: 'paid' }), order('BALL-AAAA0002')]);
    expect(el.querySelectorAll('.order-card').length).toBe(2);
    expect(el.querySelector<HTMLAnchorElement>('.order-card a.button')!.getAttribute('href')).toBe(
      '#order/BALL-AAAA0001?t=tok-BALL-AAAA0001',
    );
  });
});
