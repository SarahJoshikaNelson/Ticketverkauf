import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AdminStore } from './admin.store';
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
