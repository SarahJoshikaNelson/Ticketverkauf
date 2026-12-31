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
    inv.prices = { standing: 25, standingStudent: 23, evening: 32, seats: [45, 45, 45] };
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
    booking.setStandingQty(1);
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
    booking.setStandingQty(2);
    fixture.detectChanges();
    weiter().click();
    expect(TestBed.inject(ModalService).state()).toBeNull();
    expect(next).toHaveBeenCalled();
    expect(booking.total()).toBe(23 + 25);
    fixture.detectChanges();
    // One compact pill instead of the price-heavy box; prices only in the line items
    expect(text(el.querySelector('.summary-badge')!)).toBe('HTL-Schülerrabatt aktiv');
    const rows = [...el.querySelectorAll('.cart .cart-row:not(.cart-head)')].map((r) => [
      text(r.querySelector('.cart-label')!),
      text(r.querySelector('.cart-price')!),
    ]);
    expect(rows).toEqual([
      ['1 × HTL-Schülerpreis', '€ 23,00'],
      ['1 × € 25,00', '€ 25,00'],
    ]);
    expect(text(el.querySelector('.summary-total')!)).toContain('€ 48,00');
  });

  it('shows the HTL student ticket as its own offer: login teaser for guests, a switch when signed in', () => {
    const guest = renderShop();
    const offer = () => guest.el.querySelector('.student-offer')!;
    expect(text(offer())).toContain('HTL-Schüler-Ticket');
    expect(text(offer().querySelector('.student-offer-price')!)).toBe('€ 25,00€ 23,00');
    expect(text(offer().querySelector('button')!)).toBe('HTL-Login');
    expect(offer().querySelector('[role="switch"]')).toBeNull();
    guest.fixture.destroy();

    signIn();
    const student = renderShop();
    const booking = TestBed.inject(BookingStore);
    booking.setStandingQty(2);
    student.fixture.detectChanges();
    const card = student.el.querySelector('.student-offer')!;
    const toggle = card.querySelector<HTMLInputElement>('input[role="switch"]')!;
    expect(toggle.checked).toBe(true);
    expect(card.classList.contains('active')).toBe(true);
    expect(text(student.el.querySelector('.summary-total')!)).toContain('€ 48,00');
    toggle.click();
    student.fixture.detectChanges();
    expect(card.classList.contains('active')).toBe(false);
    expect(text(student.el.querySelector('.summary-total')!)).toContain('€ 50,00');
  });

  it('locks the seat plan until at least one standard ticket is in the cart', () => {
    const { fixture, el } = renderShop();
    expect(el.querySelector('.seats-locked')).not.toBeNull();
    expect(el.querySelector('.hall-plan')!.classList.contains('locked')).toBe(true);
    expect(el.querySelectorAll('.fp-hit:not(:disabled)').length).toBe(0);
    el.querySelector<HTMLButtonElement>('.seats-locked button')!.click();
    fixture.detectChanges();
    expect(TestBed.inject(BookingStore).draft().standingQty).toBe(1);
    expect(el.querySelector('.seats-locked')).toBeNull();
    expect(el.querySelectorAll('.fp-hit:not(:disabled)').length).toBeGreaterThan(0);
  });

  it('combines standard tickets and seats: both cards selected, one cart, inline edits', () => {
    const booking = TestBed.inject(BookingStore);
    const { fixture, el } = renderShop();
    const button = () => el.querySelector<HTMLButtonElement>('.summary .button.yellow')!;
    // Empty cart: the button says what is missing
    expect(button().disabled).toBe(true);
    expect(text(button())).toBe('Wähle mindestens 1 Ticket');
    expect(el.querySelector('.cart-empty')).not.toBeNull();

    // + on the standard card, then one seat at each of two tables from the plan (always visible):
    // a table opens the seat popup, its + adds a seat there
    el.querySelector<HTMLButtonElement>('[aria-label="Ein Standard-Ticket mehr"]')!.click();
    el.querySelector<HTMLButtonElement>('[aria-label="Ein Standard-Ticket mehr"]')!.click();
    fixture.detectChanges();
    const free = [...el.querySelectorAll<HTMLButtonElement>('.fp-hit:not(:disabled)')];
    for (const table of free.slice(0, 2)) {
      table.click();
      fixture.detectChanges();
      el.querySelector<HTMLButtonElement>('.seat-popup [aria-label="Ein Platz mehr"]')!.click();
      fixture.detectChanges();
    }

    const cards = [...el.querySelectorAll('.ticket-kind')];
    expect(cards.map((c) => c.classList.contains('selected'))).toEqual([true, true]);
    expect(text(cards[1].querySelector('.kind-action span')!)).toBe('2 Plätze gewählt');
    const heads = [...el.querySelectorAll('.cart-head')].map((h) => text(h.firstElementChild!));
    expect(heads).toEqual(['Standard-Ticket', 'Sitzplatz']);
    expect(el.querySelectorAll('.cart-group .cart-remove').length).toBe(3); // all standard + 2 tables
    // Seats: hall name once as subtitle, one "Tisch · n Plätze" line per table, price and × per line
    expect(text(el.querySelector('.cart-sub')!)).toBe('Festsaal');
    const seatRow = el
      .querySelectorAll('.cart-group')[1]
      .querySelector('.cart-row:not(.cart-head)')!;
    expect(text(seatRow.querySelector('.cart-label')!)).toMatch(/^Tisch \d+ · 1 Platz$/);
    expect(text(seatRow.querySelector('.cart-price')!)).toBe('€ 45,00');
    expect(seatRow.querySelector('.cart-remove')).not.toBeNull();
    // Less noise: no subtotal line, no "Ticketausgabe" row, no "Bestellung als" box
    expect(el.querySelector('.summary')!.textContent).not.toContain('Teilsumme');
    expect(el.querySelector('.summary')!.textContent).not.toContain('Ticketausgabe');
    expect(el.querySelector('.summary-mode')).toBeNull();
    expect(text(el.querySelector('.summary-badge')!)).toBe('Gastbestellung');
    // The stepper: −, number, + as siblings in one row
    const stepper = el.querySelector('.cart-stepper')!;
    expect([...stepper.children].map((c) => text(c))).toEqual(['−', '2', '+']);
    expect(text(el.querySelector('.summary-total')!)).toContain('€ 140,00');
    expect(button().disabled).toBe(false);
    expect(text(button())).toBe('Weiter zu deinen Daten');

    // Remove one table right in the summary; the last standard ticket stays while seats are chosen
    el.querySelectorAll<HTMLButtonElement>('.cart-group')[1]
      .querySelector<HTMLButtonElement>('.cart-remove')!
      .click();
    el.querySelector<HTMLButtonElement>('[aria-label="Alle Standard-Tickets entfernen"]')!.click();
    fixture.detectChanges();
    expect(booking.draft().standingQty).toBe(1);
    expect(booking.seatedQty()).toBe(1);
    expect(text(el.querySelector('.summary-total')!)).toContain('€ 70,00');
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

    it('left: only name + e-mail and "Code per E-Mail senden" with a hint; right: HTL login', () => {
      const { columns } = openChoice('account');
      expect(columns().length).toBe(2);
      expect(text(columns()[0])).toContain('Als Gast fortfahren');
      const inputs = [...columns()[0].querySelectorAll('input')].map((i) => i.name);
      expect(inputs).toEqual(['name', 'email']);
      expect(columns()[0].querySelector('input[type=password]')).toBeNull();
      expect(text(columns()[0])).not.toContain('Registrieren');
      expect(text(columns()[0].querySelector('button[type=submit]')!)).toBe(
        'Code per E-Mail senden',
      );
      expect(text(columns()[0].querySelector('.guest-hint')!)).toBe(
        'Wir senden dir einen Bestätigungscode an deine E-Mail-Adresse, um deinen Gastzugang zu aktivieren.',
      );
      expect(text(columns()[1])).toContain('Als HTL-Schüler:in anmelden');
      expect(text(columns()[1])).toContain('1× vergünstigtes Schüler-Ticket um € 23,00');
    });

    async function settle(fixture: { detectChanges(): void }) {
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
      fixture.detectChanges();
    }

    it('sends a code, switches to the code step, and only the right code signs the guest in (from the checkout: on to the details)', async () => {
      const http = TestBed.inject(HttpTestingController);
      const booking = TestBed.inject(BookingStore);
      const next = vi.spyOn(booking, 'next').mockResolvedValue();
      const { el, fixture, button } = openChoice('checkout');
      const form = el.querySelector<HTMLFormElement>('.guest-form')!;
      (form.elements.namedItem('name') as HTMLInputElement).value = 'Oma Huber';
      (form.elements.namedItem('email') as HTMLInputElement).value = 'Oma@Example.invalid';
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      const link = http.expectOne((r) => r.url.endsWith('/auth/guest/link'));
      expect(link.request.body).toEqual({ name: 'Oma Huber', email: 'oma@example.invalid' });
      // Not signed in before the code is confirmed
      expect(TestBed.inject(AuthService).loggedIn()).toBe(false);
      link.flush(null, { status: 204, statusText: 'No Content' });
      await settle(fixture);

      // Step 2 on the same dialog: no name/e-mail fields, the address and a code field
      expect(el.querySelector('.guest-form')).toBeNull();
      expect(text(el.querySelector('#modal-title')!)).toBe('Fast geschafft!');
      expect(text(el.querySelector('.code-intro')!)).toBe(
        'Wir haben einen 6-stelligen Code an oma@example.invalid gesendet. Bitte gib ihn hier ein, um fortzufahren.',
      );
      const code = el.querySelector<HTMLInputElement>('#guest-code')!;
      expect(code.autocomplete).toBe('one-time-code');
      expect(button('Code erneut senden (60 s)').disabled).toBe(true);
      expect(text(el.querySelector('.code-spam')!)).toContain('Spam-Ordner');

      const codeForm = el.querySelector<HTMLFormElement>('.guest-code-form')!;
      code.value = '000000';
      codeForm.dispatchEvent(new Event('submit', { cancelable: true }));
      http
        .expectOne((r) => r.url.endsWith('/auth/guest/verify'))
        .flush({ code: 'INVALID_CODE', message: 'x' }, { status: 401, statusText: 'Unauthorized' });
      await settle(fixture);
      expect(text(el.querySelector('.guest-error')!)).toBe(
        'Falscher oder abgelaufener Code. Bitte versuche es erneut.',
      );
      expect(TestBed.inject(ModalService).state()).not.toBeNull();

      code.value = '123 456';
      codeForm.dispatchEvent(new Event('submit', { cancelable: true }));
      const verify = http.expectOne((r) => r.url.endsWith('/auth/guest/verify'));
      expect(verify.request.body).toEqual({ email: 'oma@example.invalid', code: '123456' });
      verify.flush({
        token: 'S',
        name: 'Oma Huber',
        email: 'oma@example.invalid',
        expiresAt: '2027-01-01T00:00:00Z',
      });
      await settle(fixture);

      expect(TestBed.inject(ModalService).state()).toBeNull();
      expect(TestBed.inject(AuthService).guestVerified()).toBe(true);
      expect(booking.draft()).toMatchObject({
        mode: 'guest',
        name: 'Oma Huber',
        email: 'oma@example.invalid',
      });
      expect(next).toHaveBeenCalled();
    });

    it('"E-Mail-Adresse ändern" goes back to the filled-in form', async () => {
      const http = TestBed.inject(HttpTestingController);
      const { el, fixture, button } = openChoice('account');
      const form = el.querySelector<HTMLFormElement>('.guest-form')!;
      (form.elements.namedItem('name') as HTMLInputElement).value = 'Ben';
      (form.elements.namedItem('email') as HTMLInputElement).value = 'ben@exampel.invalid';
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      http
        .expectOne((r) => r.url.endsWith('/auth/guest/link'))
        .flush(null, { status: 204, statusText: 'No Content' });
      await settle(fixture);

      button('E-Mail-Adresse ändern').click();
      fixture.detectChanges();
      const again = el.querySelector<HTMLFormElement>('.guest-form')!;
      expect((again.elements.namedItem('name') as HTMLInputElement).value).toBe('Ben');
      expect((again.elements.namedItem('email') as HTMLInputElement).value).toBe(
        'ben@exampel.invalid',
      );
    });

    it('"Mit HTL-Account anmelden" starts the Keycloak login (from the checkout: back to the tickets)', () => {
      const login = vi.spyOn(TestBed.inject(BookingStore), 'loginForCheckout').mockResolvedValue();
      openChoice('checkout').button('Mit HTL-Account anmelden').click();
      expect(login).toHaveBeenCalledWith(1);
    });
  });
});
