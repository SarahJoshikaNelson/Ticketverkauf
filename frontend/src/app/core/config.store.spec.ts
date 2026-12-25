import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { BookingStore } from './booking.store';
import { ConfigStore, SUPPORT_EMAIL_FALLBACK } from './config.store';
import { viennaDatePlusDays } from './format';
import { InventoryStore } from './inventory.store';
import { AppConfig } from './models';
import { inventoryFor, seedOrders } from './testing/seed-data';
import { ToastService } from './toast.service';

describe('ConfigStore', () => {
  let config: ConfigStore;
  let http: HttpTestingController;

  const base: AppConfig = {
    presaleStatus: 'ACTIVE',
    supportEmail: 'hilfe@example.invalid',
    paymentDeadlineDays: 7,
    keycloakIssuer: 'https://auth-dev.htl-leonding.ac.at/realms/htl-leonding',
    keycloakClientId: 'maturaball-ticketverwaltung-frontend',
  };

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    config = TestBed.inject(ConfigStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function load(c: AppConfig): Promise<void> {
    const done = config.load();
    http.expectOne((r) => r.url.endsWith('/config')).flush(c);
    await done;
  }

  it('falls back to an open presale and the default support address without the backend', async () => {
    const done = config.load();
    http
      .expectOne((r) => r.url.endsWith('/config'))
      .error(new ProgressEvent('error'), { status: 0 });
    await done;
    expect(config.open()).toBe(true);
    expect(config.supportEmail()).toBe(SUPPORT_EMAIL_FALLBACK);
    expect(config.deadlineDays()).toBe(7);
  });

  it('knows when the presale has not started or is over', async () => {
    await load({ ...base, presaleStart: '2099-01-10T18:00:00+01:00' });
    expect(config.presaleStatus()).toBe('NOT_STARTED');
    expect(config.open()).toBe(false);
    expect(config.presaleMessage()).toBe(
      'Der Online-Vorverkauf startet am 10.01.2099 um 18:00 Uhr. Bis dahin kannst du dich schon umsehen.',
    );

    await load({
      ...base,
      presaleStart: '2020-01-01T00:00:00+01:00',
      presaleEnd: '2020-02-01T00:00:00+01:00',
    });
    expect(config.presaleStatus()).toBe('ENDED');
    expect(config.presaleMessage()).toContain('Der Online-Vorverkauf ist geschlossen.');
    expect(config.closedLabel()).toBe('Vorverkauf geschlossen');

    await load(base);
    expect(config.open()).toBe(true);
    expect(config.presaleMessage()).toBeNull();
    expect(config.supportEmail()).toBe('hilfe@example.invalid');
  });

  it('computes the due date on the Vienna calendar', () => {
    // 15.12.2026, 23:30 in Vienna (22:30 UTC) + 7 days → 22.12.2026
    expect(viennaDatePlusDays(Date.parse('2026-12-15T22:30:00Z'), 7)).toBe('22.12.2026');
    // 31.12.2026, 00:30 in Vienna (still 30.12. in UTC) + 7 days → 07.01.2027
    expect(viennaDatePlusDays(Date.parse('2026-12-30T23:30:00Z'), 7)).toBe('07.01.2027');
  });

  it('blocks "Weiter" while the presale is closed', async () => {
    await load({ ...base, presaleStart: '2099-01-10T18:00:00+01:00' });
    const booking = TestBed.inject(BookingStore);
    TestBed.inject(InventoryStore).data.set(inventoryFor(seedOrders()));
    booking.setStandingQty(1);
    booking.changeTableSeats(4, 1);
    await booking.next();
    http.expectNone((r) => r.url.endsWith('/seats/hold'));
    expect(booking.step()).toBe(1);
    expect(TestBed.inject(ToastService).message()).toContain(
      'Der Online-Vorverkauf startet am 10.01.2099',
    );
  });
});
