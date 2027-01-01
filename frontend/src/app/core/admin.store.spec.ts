import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AdminStore } from './admin.store';
import { VorballOrder } from './models';
import { ToastService } from './toast.service';

describe('AdminStore: printed tickets as PDF', () => {
  let admin: AdminStore;
  let http: HttpTestingController;
  let toast: ToastService;
  const url = (r: { url: string }) => r.url.endsWith('/admin/tickets/printed/pdf');

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    admin = TestBed.inject(AdminStore);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  async function flush(): Promise<void> {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }

  it('downloads gedruckte-tickets.pdf and shows a busy state meanwhile', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:pdf');
    URL.revokeObjectURL = vi.fn();
    const clicked: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ download: this.download, href: this.href });
    });

    const done = admin.downloadPrintedTickets();
    expect(admin.pdfBusy()).toBe(true);
    const req = http.expectOne(url);
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['%PDF-1.7'], { type: 'application/pdf' }), {
      headers: { 'X-Ticket-Count': '3' },
    });
    await done;

    expect(clicked).toEqual([{ download: 'gedruckte-tickets.pdf', href: 'blob:pdf' }]);
    expect(admin.pdfBusy()).toBe(false);
    expect(toast.message()).toBe('3 gedruckte Tickets als PDF exportiert.');
  });

  it('explains when there are no printed tickets yet (JSON error inside a blob)', async () => {
    const done = admin.downloadPrintedTickets();
    const req = http.expectOne(url);
    await flush();
    req.flush(
      new Blob(
        [
          JSON.stringify({
            code: 'NO_PRINTED_TICKETS',
            message: 'Es gibt noch keine gedruckten Tickets.',
          }),
        ],
        {
          type: 'application/json',
        },
      ),
      { status: 404, statusText: 'Not Found' },
    );
    await done;
    expect(toast.message()).toBe('Es gibt noch keine gedruckten Tickets.');
    expect(admin.pdfBusy()).toBe(false);
  });
});

describe('AdminStore: Vorball orders (bank transfer only)', () => {
  let admin: AdminStore;
  let http: HttpTestingController;

  const order = (over: Partial<VorballOrder>): VorballOrder => ({
    id: 'VORBALL-2026-AAAAAA',
    firstName: 'Vera',
    lastName: 'Vorball',
    email: 'vera@example.invalid',
    quantityEvent: 1,
    quantitySeason: 0,
    unitPriceEvent: 8,
    unitPriceSeason: 10,
    totalAmount: 8,
    status: 'awaiting_payment',
    pickedUp: false,
    createdAt: '2026-12-23T10:00:00+01:00',
    ...over,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    admin = TestBed.inject(AdminStore);
    http = TestBed.inject(HttpTestingController);
    admin.vorballOrders.set([
      order({}),
      order({ id: 'VORBALL-2026-BBBBBB', firstName: 'Ben', lastName: 'Bauer', status: 'paid' }),
      order({ id: 'VORBALL-2026-CCCCCC', status: 'paid', pickedUp: true }),
      order({ id: 'VORBALL-2026-DDDDDD', status: 'cancelled' }),
    ]);
  });

  afterEach(() => http.verify());

  it('finds an order by the Verwendungszweck from the bank statement', () => {
    admin.vorballSearch.set('ben bauer vorball-2026-bbbbbb');
    expect(admin.vorballFiltered().map((o) => o.id)).toEqual(['VORBALL-2026-BBBBBB']);
  });

  it('counts the status views; "Abholung offen" means paid and not picked up', () => {
    expect(admin.vorballViewCount('all')).toBe(4);
    expect(admin.vorballViewCount('awaiting_payment')).toBe(1);
    expect(admin.vorballViewCount('paid')).toBe(2);
    expect(admin.vorballViewCount('pickup')).toBe(1);
    expect(admin.vorballViewCount('cancelled')).toBe(1);
  });

  it('marks an order paid as bank transfer only', async () => {
    const done = admin.vorballMarkPaid('VORBALL-2026-AAAAAA');
    const req = http.expectOne((r) =>
      r.url.endsWith('/admin/vorball/orders/VORBALL-2026-AAAAAA/paid'),
    );
    expect(req.request.params.get('method')).toBe('transfer');
    req.flush(order({ status: 'paid', paymentMethod: 'transfer' }));
    for (let i = 0; i < 10; i++) await Promise.resolve();
    http.expectOne((r) => r.url.endsWith('/admin/vorball/orders')).flush([]);
    http.expectOne((r) => r.url.endsWith('/admin/vorball/stats')).flush(null);
    expect(await done).toBe(true);
  });
});
