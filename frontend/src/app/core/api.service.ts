import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

/** A guest session after clicking a link from the guest's mailbox (login link or order confirmation). */
export interface GuestSession {
  token: string;
  name: string;
  email: string;
  expiresAt: string;
}
import { clientToken } from './client-token';
import {
  AdminStats,
  AppConfig,
  CheckIn,
  CreateOrderRequest,
  Inventory,
  Me,
  Order,
  PaymentMethod,
  PresaleInviteResult,
  PresaleToken,
  PresaleValidation,
  SaleMode,
  TableSeats,
  CreateVorballOrderRequest,
  VorballAvailability,
  VorballOrder,
  VorballStats,
} from './models';

/**
 * Relative, so the app always talks to the host it was loaded from: in development the Angular dev
 * server proxies `/api` to Quarkus (proxy.conf.json), which also works through a public tunnel.
 */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => '/api',
});

/** Normalised backend error. `status` 0 means the server could not be reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** On `SEAT_TAKEN`: the tables with too few free seats, `qty` = seats still free there. */
    readonly tables: TableSeats[] = [],
  ) {
    super(message);
  }

  static from(err: unknown): ApiError {
    if (err instanceof ApiError) return err;
    if (err instanceof HttpErrorResponse) {
      const body = err.error ?? {};
      return new ApiError(
        err.status,
        body.code ?? 'HTTP_' + err.status,
        body.message ?? err.message,
        body.tables ?? [],
      );
    }
    return new ApiError(0, 'UNKNOWN', String(err));
  }
}

export const NETWORK_ERROR_MESSAGE =
  'Der Server ist gerade nicht erreichbar. Bitte versuche es erneut.';

/** A scan without an answer counts as "no connection": nobody can wait longer at the entrance. */
const CHECK_IN_TIMEOUT_MS = 10_000;

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  private async call<T>(request: Promise<T>): Promise<T> {
    try {
      return await request;
    } catch (err) {
      throw ApiError.from(err);
    }
  }

  /** Login state for the current access token (anonymous without one). */
  me(): Promise<Me> {
    return this.call(firstValueFrom(this.http.get<Me>(`${this.base}/me`)));
  }

  config(): Promise<AppConfig> {
    return this.call(firstValueFrom(this.http.get<AppConfig>(`${this.base}/config`)));
  }

  /** Seats held by this browser session are not reported as occupied (`Client-Token` header). */
  inventory(): Promise<Inventory> {
    return this.call(
      firstValueFrom(
        this.http.get<Inventory>(`${this.base}/inventory`, {
          headers: { 'Client-Token': clientToken() },
        }),
      ),
    );
  }

  /**
   * Holds seats at the chosen tables for this browser session (10 minutes); the server assigns
   * them. 409 `SEAT_TAKEN` names the tables that are too full.
   */
  holdSeats(
    tables: TableSeats[],
    presaleToken?: string | null,
  ): Promise<{ tables: TableSeats[]; holdExpiresAt: string }> {
    return this.call(
      firstValueFrom(
        this.http.post<{ tables: TableSeats[]; holdExpiresAt: string }>(`${this.base}/seats/hold`, {
          clientToken: clientToken(),
          tables,
          ...(presaleToken ? { presaleToken } : {}),
        }),
      ),
    );
  }

  /** Checks a presale invite link without using it up. */
  validatePresale(token: string): Promise<PresaleValidation> {
    return this.call(
      firstValueFrom(
        this.http.get<PresaleValidation>(`${this.base}/presale/validate`, { params: { token } }),
      ),
    );
  }

  adminSaleMode(): Promise<SaleMode> {
    return this.call(
      firstValueFrom(this.http.get<{ mode: SaleMode }>(`${this.base}/admin/presale/mode`)),
    ).then((r) => r.mode);
  }

  setSaleMode(mode: SaleMode): Promise<SaleMode> {
    return this.call(
      firstValueFrom(
        this.http.put<{ mode: SaleMode }>(`${this.base}/admin/presale/mode`, { mode }),
      ),
    ).then((r) => r.mode);
  }

  /** E-mails a one-time presale link to every address in `text` (one per line; CSV works too). */
  sendPresaleInvites(text: string): Promise<PresaleInviteResult[]> {
    return this.call(
      firstValueFrom(
        this.http.post<PresaleInviteResult[]>(`${this.base}/admin/presale/invite`, { text }),
      ),
    );
  }

  /**
   * All printed ball cards as one PDF (one ticket per page) with the number of tickets. Errors come
   * back as a JSON blob; they are read here so callers get the usual `ApiError` (e.g. 404
   * `NO_PRINTED_TICKETS`).
   */
  async printedTicketsPdf(): Promise<{ blob: Blob; count: number }> {
    try {
      const res = await firstValueFrom(
        this.http.get(`${this.base}/admin/tickets/printed/pdf`, {
          responseType: 'blob',
          observe: 'response',
        }),
      );
      return { blob: res.body!, count: Number(res.headers.get('X-Ticket-Count') ?? 0) };
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
        let body: { code?: string; message?: string } = {};
        try {
          body = JSON.parse(await err.error.text());
        } catch {
          // not JSON
        }
        throw new ApiError(
          err.status,
          body.code ?? 'HTTP_' + err.status,
          body.message ?? err.message,
        );
      }
      throw ApiError.from(err);
    }
  }

  // ---- Vorball am Empire (separate shop) ----------------------------------------------------------

  vorballAvailability(): Promise<VorballAvailability> {
    return this.call(
      firstValueFrom(this.http.get<VorballAvailability>(`${this.base}/vorball/availability`)),
    );
  }

  createVorballOrder(
    body: CreateVorballOrderRequest,
    idempotencyKey: string,
  ): Promise<VorballOrder> {
    return this.call(
      firstValueFrom(
        this.http.post<VorballOrder>(`${this.base}/vorball/orders`, body, {
          headers: { 'Idempotency-Key': idempotencyKey },
        }),
      ),
    );
  }

  /** The confirmation link from the first Vorball mail (`#vorball?confirm=<ref>&t=<token>`). */
  verifyVorballOrder(id: string, token: string): Promise<VorballOrder> {
    const url = `${this.base}/vorball/orders/${encodeURIComponent(id)}/verify`;
    return this.call(
      firstValueFrom(this.http.post<VorballOrder>(url, {}, { params: { t: token } })),
    );
  }

  adminVorballOrders(): Promise<VorballOrder[]> {
    return this.call(
      firstValueFrom(this.http.get<VorballOrder[]>(`${this.base}/admin/vorball/orders`)),
    );
  }

  adminVorballStats(): Promise<VorballStats> {
    return this.call(
      firstValueFrom(this.http.get<VorballStats>(`${this.base}/admin/vorball/stats`)),
    );
  }

  /** Vorball: the bank transfer came in (the only way to pay a Vorball card). */
  vorballMarkPaid(id: string): Promise<VorballOrder> {
    const url = `${this.base}/admin/vorball/orders/${encodeURIComponent(id)}/paid`;
    return this.call(
      firstValueFrom(this.http.post<VorballOrder>(url, {}, { params: { method: 'transfer' } })),
    );
  }

  /** The physical cards were handed out at HTL (`false` takes a mis-click back). */
  vorballPickup(id: string, pickedUp: boolean): Promise<VorballOrder> {
    const url = `${this.base}/admin/vorball/orders/${encodeURIComponent(id)}/pickup`;
    return this.call(
      firstValueFrom(
        this.http.post<VorballOrder>(url, {}, { params: { pickedUp: String(pickedUp) } }),
      ),
    );
  }

  vorballCancel(id: string): Promise<VorballOrder> {
    const url = `${this.base}/admin/vorball/orders/${encodeURIComponent(id)}/cancel`;
    return this.call(firstValueFrom(this.http.post<VorballOrder>(url, {})));
  }

  presaleTokens(): Promise<PresaleToken[]> {
    return this.call(
      firstValueFrom(this.http.get<PresaleToken[]>(`${this.base}/admin/presale/tokens`)),
    );
  }

  /** Gives this browser session's held seats back. */
  releaseSeats(): Promise<void> {
    return this.call(
      firstValueFrom(
        this.http.post<void>(`${this.base}/seats/release`, { clientToken: clientToken() }),
      ),
    );
  }

  createOrder(body: CreateOrderRequest, idempotencyKey: string): Promise<Order> {
    return this.call(
      firstValueFrom(
        this.http.post<Order>(`${this.base}/orders`, body, {
          headers: { 'Idempotency-Key': idempotencyKey },
        }),
      ),
    );
  }

  /** One order; `token` is its access token (the owning HTL account works without). */
  order(id: string, token?: string | null): Promise<Order> {
    return this.call(
      firstValueFrom(
        this.http.get<Order>(`${this.base}/orders/${encodeURIComponent(id)}`, {
          params: token ? { t: token } : {},
        }),
      ),
    );
  }

  /** E-mails the 6-digit login code (plus a one-click link) for the guest login (429 when asked too often). */
  guestLink(name: string, email: string): Promise<void> {
    return this.call(
      firstValueFrom(this.http.post<void>(`${this.base}/auth/guest/link`, { name, email })),
    );
  }

  /** The code from the login mail was typed: a session for the confirmed address (401 `INVALID_CODE`). */
  guestVerifyCode(email: string, code: string): Promise<GuestSession> {
    return this.call(
      firstValueFrom(
        this.http.post<GuestSession>(`${this.base}/auth/guest/verify`, { email, code }),
      ),
    );
  }

  /** The login link was clicked: a session for the guest's confirmed address (401 `INVALID_LINK`). */
  guestSessionFromLink(token: string): Promise<GuestSession> {
    return this.call(
      firstValueFrom(this.http.post<GuestSession>(`${this.base}/auth/guest/session`, { token })),
    );
  }

  /** The order confirmation link was clicked (`&k=`): the same session, no extra mail needed. */
  guestSessionFromOrder(orderId: string, key: string): Promise<GuestSession> {
    return this.call(
      firstValueFrom(
        this.http.post<GuestSession>(`${this.base}/auth/guest/from-order`, { orderId, key }),
      ),
    );
  }

  /** The orders this browser placed or opened (booking number + access token); others are left out. */
  ordersByRefs(refs: { id: string; token: string }[]): Promise<Order[]> {
    if (!refs.length) return Promise.resolve([]);
    return this.call(firstValueFrom(this.http.post<Order[]>(`${this.base}/orders/by-refs`, refs)));
  }

  guestLogout(token: string): Promise<void> {
    return this.call(
      firstValueFrom(
        this.http.post<void>(
          `${this.base}/auth/guest/logout`,
          {},
          { headers: { 'X-Guest-Session': token } },
        ),
      ),
    );
  }

  /** "Meine Tickets": the HTL account's orders, or all orders of a guest's confirmed e-mail address. */
  myOrders(): Promise<Order[]> {
    return this.call(firstValueFrom(this.http.get<Order[]>(`${this.base}/my-orders`)));
  }

  /** The confirmation link from the first e-mail (it carries the order's access token). */
  verifyOrder(id: string, token?: string | null): Promise<Order> {
    return this.call(
      firstValueFrom(
        this.http.post<Order>(
          `${this.base}/orders/${encodeURIComponent(id)}/verify`,
          {},
          {
            params: token ? { t: token } : {},
          },
        ),
      ),
    );
  }

  /** URL of the GiroCode (EPC QR code) PNG for a confirmed order's bank transfer. */
  paymentQrUrl(orderId: string, token?: string | null): string {
    return `${this.base}/orders/${encodeURIComponent(orderId)}/payment-qr${token ? '?t=' + encodeURIComponent(token) : ''}`;
  }

  /** URL of a paid ticket's QR code image, by ticket number (`001001`). */
  ticketQrUrl(orderId: string, ticketNumber: string, token?: string | null): string {
    return `${this.base}/orders/${encodeURIComponent(orderId)}/tickets/${encodeURIComponent(ticketNumber)}/qr${token ? '?t=' + encodeURIComponent(token) : ''}`;
  }

  /** Paid / outstanding / expected revenue and tickets per category (exact server totals). */
  adminStats(): Promise<AdminStats> {
    return this.call(firstValueFrom(this.http.get<AdminStats>(`${this.base}/admin/stats`)));
  }

  adminOrders(): Promise<Order[]> {
    return this.call(firstValueFrom(this.http.get<Order[]>(`${this.base}/admin/orders`)));
  }

  markPaid(id: string, method: PaymentMethod): Promise<Order> {
    const url = `${this.base}/admin/orders/${encodeURIComponent(id)}/payment`;
    return this.call(firstValueFrom(this.http.post<Order>(url, {}, { params: { method } })));
  }

  cancelOrder(id: string): Promise<Order> {
    return this.call(
      firstValueFrom(
        this.http.post<Order>(`${this.base}/admin/orders/${encodeURIComponent(id)}/cancel`, {}),
      ),
    );
  }

  /** Entrance: checks the ticket with this QR content in (door staff only). */
  checkIn(token: string): Promise<CheckIn> {
    return this.call(
      firstValueFrom(
        this.http
          .post<CheckIn>(`${this.base}/scanner/check-in`, { token })
          .pipe(timeout(CHECK_IN_TIMEOUT_MS)),
      ),
    );
  }
}
