import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ApiError } from './api.service';
import { AppConfig, SaleMode } from './models';
import { PRESALE_LOCKED_MESSAGE, PresaleStore } from './presale.store';

describe('PresaleStore (Maturanten presale gate)', () => {
  let presale: PresaleStore;
  let http: HttpTestingController;

  const config = (saleMode: SaleMode): AppConfig => ({
    presaleStatus: 'ACTIVE',
    supportEmail: 'hilfe@example.invalid',
    paymentDeadlineDays: 7,
    keycloakIssuer: 'https://auth-dev.htl-leonding.ac.at/realms/htl-leonding',
    keycloakClientId: 'maturaball-ticketverwaltung-frontend',
    saleMode,
  });

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    presale = TestBed.inject(PresaleStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function resolve(mode: SaleMode, token: string | null, validation?: object): Promise<void> {
    const done = presale.resolve(token);
    http.expectOne((r) => r.url.endsWith('/config')).flush(config(mode));
    if (validation) {
      const isValidate = (r: { url: string }) => r.url.endsWith('/presale/validate');
      let reqs = http.match(isValidate);
      for (let i = 0; i < 50 && !reqs.length; i++) {
        await Promise.resolve();
        reqs = http.match(isValidate);
      }
      expect(reqs.length).toBe(1);
      expect(reqs[0].request.params.get('token')).toBe(
        token ?? sessionStorage.getItem('ball-presale-token'),
      );
      reqs[0].flush(validation);
    }
    await done;
  }

  it('locks the booking flow during the presale without a link', async () => {
    await resolve('PRESALE', null);
    expect(presale.locked()).toBe(true);
    expect(presale.lockedMessage()).toBe(PRESALE_LOCKED_MESSAGE);
    expect(presale.linkError()).toBeNull();
  });

  it('unlocks with a valid link, keeps it in sessionStorage and sends it with the order', async () => {
    await resolve('PRESALE', 'tok-1', { valid: true, email: 'm@example.invalid', used: false });
    expect(presale.locked()).toBe(false);
    expect(presale.email()).toBe('m@example.invalid');
    expect(sessionStorage.getItem('ball-presale-token')).toBe('tok-1');
    expect(presale.orderToken()).toBe('tok-1');

    // Reload of the page without the query: the kept token is checked again.
    await resolve('PRESALE', null, { valid: true, email: 'm@example.invalid', used: false });
    expect(presale.locked()).toBe(false);

    presale.consumed();
    expect(sessionStorage.getItem('ball-presale-token')).toBeNull();
    expect(presale.locked()).toBe(true);
  });

  it('shows an error for a used or unknown link and stays locked', async () => {
    await resolve('PRESALE', 'tok-used', { valid: false, email: 'm@example.invalid', used: true });
    expect(presale.locked()).toBe(true);
    expect(presale.linkError()).toContain('bereits für eine Bestellung verwendet');
    expect(sessionStorage.getItem('ball-presale-token')).toBeNull();

    await resolve('PRESALE', 'nope', { valid: false, used: false });
    expect(presale.linkError()).toContain('ungültig');
  });

  it('forgets the link when the server rejects it on the order', async () => {
    await resolve('PRESALE', 'tok-2', { valid: true, email: 'm@example.invalid', used: false });
    expect(presale.rejected(new ApiError(403, 'PRESALE_TOKEN_USED', 'schon benutzt'))).toBe(true);
    expect(presale.locked()).toBe(true);
    expect(presale.orderToken()).toBeNull();
    expect(presale.rejected(new ApiError(409, 'SEAT_TAKEN', 'weg'))).toBe(false);
  });

  it('is open for everyone in public mode and closed for everyone when coming soon', async () => {
    await resolve('PUBLIC', null);
    expect(presale.locked()).toBe(false);
    expect(presale.orderToken()).toBeNull();
    await resolve('COMING_SOON', null);
    expect(presale.locked()).toBe(true);
    expect(presale.lockedMessage()).toBe('Der Ticketverkauf ist bald verfügbar.');
  });
});
