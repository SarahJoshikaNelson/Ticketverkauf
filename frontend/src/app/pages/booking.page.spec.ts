import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService, authInterceptor } from '../core/auth.service';
import { BookingStore } from '../core/booking.store';
import { InventoryStore } from '../core/inventory.store';
import { ModalService } from '../core/modal.service';
import { inventoryFor, seedOrders } from '../core/testing/seed-data';
import { ModalHostComponent } from '../modal-host.component';
import { BookingPage } from './booking.page';

/** Text with the non-breaking spaces of the euro format ("€ 25,00") as plain spaces. */
const text = (n: Element) => n.textContent!.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

describe('Shop: optional HTL login via the two-column choice', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    window.scrollTo = () => {};
    TestBed.configureTestingModule({
      imports: [BookingPage, ModalHostComponent],
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    const inv = inventoryFor(seedOrders());
    inv.prices = { standing: 25, seated: 45, standingStudent: 23 };
    TestBed.inject(InventoryStore).data.set(inv);
  });

  function signIn(): void {
    const auth = TestBed.inject(AuthService);
    (auth as unknown as { tokens: { set(v: unknown): void } }).tokens.set({
      access: 'AT',
      expiresAt: Date.now() + 300_000,
    });
    auth.me.set({
      authenticated: true,
      name: 'Anna Schülerin',
      email: 'if220001@students.htl-leonding.ac.at',
      isAdmin: false,
      canBuyStudentTicket: true,
    });
  }

  function renderShop() {
    const fixture = TestBed.createComponent(BookingPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const weiter = () =>
      [...el.querySelectorAll<HTMLButtonElement>('.summary .button')].find((b) =>
        b.textContent!.includes('Weiter'),
      )!;
    return { fixture, el, weiter };
  }

  it('the ticket page is clean again: no extra cards above "Wie möchtest du mitfeiern?"', () => {
    const { el } = renderShop();
    expect(el.querySelector('.panel h2')!.textContent).toBe('Wie möchtest du mitfeiern?');
    expect(el.textContent).not.toContain('Wie bestellst du?');
  });

  it('"Weiter" without a login opens the choice; once signed in as a guest it just continues', () => {
    const booking = TestBed.inject(BookingStore);
    const modal = TestBed.inject(ModalService);
    const next = vi.spyOn(booking, 'next').mockResolvedValue();
    const { weiter } = renderShop();

    weiter().click();
    expect(modal.state()?.kind).toBe('login');
    expect(modal.loginPurpose).toBe('checkout');
    expect(next).not.toHaveBeenCalled();

    modal.close();
    TestBed.inject(AuthService).continueAsGuest('Oma Huber', 'oma@example.invalid');
    weiter().click();
    expect(modal.state()).toBeNull();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('signed in: no choice, 1 × € 23,00 + € 25,00 for the rest', () => {
    signIn();
    const booking = TestBed.inject(BookingStore);
    const next = vi.spyOn(booking, 'next').mockResolvedValue();
    const { fixture, el, weiter } = renderShop();
    booking.changeQty(1); // 2 standard tickets
    fixture.detectChanges();
    weiter().click();
    expect(TestBed.inject(ModalService).state()).toBeNull();
    expect(next).toHaveBeenCalled();
    expect(booking.total()).toBe(23 + 25);
    const rows = [...el.querySelectorAll('.summary .summary-row')].map((r) =>
      [...r.querySelectorAll('span')].map((x) => text(x)),
    );
    expect(rows).toContainEqual(['1 × HTL-Schüler-Ticket', '€ 23,00']);
    expect(rows).toContainEqual(['1 × Standard-Ticket', '€ 25,00 / Pers.']);
    expect(text(el.querySelector('.summary-total')!)).toContain('€ 48,00');
  });

  describe('the login dialog', () => {
    function openChoice(purpose: 'account' | 'checkout') {
      TestBed.inject(ModalService).openLogin(purpose);
      const fixture = TestBed.createComponent(ModalHostComponent);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const columns = () => [...el.querySelectorAll('.login-option')];
      const button = (label: string) =>
        [...el.querySelectorAll<HTMLButtonElement>('button')].find(
          (b) => b.textContent!.trim() === label,
        )!;
      return { fixture, el, columns, button };
    }

    it('left: only name + e-mail and "Weiter als Gast"; right: HTL login', () => {
      const { columns } = openChoice('account');
      expect(columns().length).toBe(2);
      expect(text(columns()[0])).toContain('Als Gast fortfahren');
      const inputs = [...columns()[0].querySelectorAll('input')].map((i) => i.name);
      expect(inputs).toEqual(['name', 'email']);
      expect(columns()[0].querySelector('input[type=password]')).toBeNull();
      expect(text(columns()[0])).not.toContain('Registrieren');
      expect(text(columns()[0])).toContain('Weiter als Gast');
      expect(text(columns()[1])).toContain('Als HTL-Schüler:in anmelden');
      expect(text(columns()[1])).toContain('1× vergünstigtes Schüler-Ticket um € 23,00');
    });

    it('"Weiter als Gast" logs in, closes and fills in name + e-mail (from the checkout: on to the details)', async () => {
      const booking = TestBed.inject(BookingStore);
      const next = vi.spyOn(booking, 'next').mockResolvedValue();
      const { el } = openChoice('checkout');
      const form = el.querySelector<HTMLFormElement>('.guest-form')!;
      (form.elements.namedItem('name') as HTMLInputElement).value = 'Oma Huber';
      (form.elements.namedItem('email') as HTMLInputElement).value = 'Oma@Example.invalid';
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();

      expect(TestBed.inject(ModalService).state()).toBeNull();
      expect(TestBed.inject(AuthService).loggedIn()).toBe(true);
      expect(booking.draft()).toMatchObject({
        mode: 'guest',
        name: 'Oma Huber',
        email: 'oma@example.invalid',
      });
      expect(next).toHaveBeenCalled();
    });

    it('"Mit HTL-Account anmelden" starts the Keycloak login (from the checkout: back to the tickets)', () => {
      const login = vi.spyOn(TestBed.inject(BookingStore), 'loginForCheckout').mockResolvedValue();
      openChoice('checkout').button('Mit HTL-Account anmelden').click();
      expect(login).toHaveBeenCalledWith(1);
    });
  });
});
