import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { clientToken } from './client-token';
import {
  AppConfig,
  CreateOrderRequest,
  Inventory,
  Order,
  PaymentMethod,
  TableSeats,
  User,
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
  holdSeats(tables: TableSeats[]): Promise<{ tables: TableSeats[]; holdExpiresAt: string }> {
    return this.call(
      firstValueFrom(
        this.http.post<{ tables: TableSeats[]; holdExpiresAt: string }>(`${this.base}/seats/hold`, {
          clientToken: clientToken(),
          tables,
        }),
      ),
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

  order(id: string): Promise<Order> {
    return this.call(
      firstValueFrom(this.http.get<Order>(`${this.base}/orders/${encodeURIComponent(id)}`)),
    );
  }

  orders(ids: string[]): Promise<Order[]> {
    if (!ids.length) return Promise.resolve([]);
    const params = new HttpParams({ fromObject: { id: ids } });
    return this.call(firstValueFrom(this.http.get<Order[]>(`${this.base}/orders`, { params })));
  }

  verifyOrder(id: string): Promise<Order> {
    return this.call(
      firstValueFrom(
        this.http.post<Order>(`${this.base}/orders/${encodeURIComponent(id)}/verify`, {}),
      ),
    );
  }

  /** E-mails a one-time login link (`#login/<token>`) to the school address. */
  requestLogin(name: string, email: string): Promise<void> {
    return this.call(
      firstValueFrom(this.http.post<void>(`${this.base}/login-requests`, { name, email })),
    );
  }

  confirmLogin(mailId: string): Promise<User> {
    return this.call(
      firstValueFrom(
        this.http.post<User>(
          `${this.base}/login-requests/${encodeURIComponent(mailId)}/confirm`,
          {},
        ),
      ),
    );
  }

  /** URL of the GiroCode (EPC QR code) PNG for a confirmed order's bank transfer. */
  paymentQrUrl(orderId: string): string {
    return `${this.base}/orders/${encodeURIComponent(orderId)}/payment-qr`;
  }

  /** URL of a paid ticket's QR code image, by ticket number (`CARS-0001`). */
  ticketQrUrl(orderId: string, ticketNumber: string): string {
    return `${this.base}/orders/${encodeURIComponent(orderId)}/tickets/${encodeURIComponent(ticketNumber)}/qr`;
  }

  /** 401 wrong password, 429 too many attempts (locked for a few minutes). */
  adminLogin(password: string): Promise<{ token: string; expiresAt: string }> {
    return this.call(
      firstValueFrom(
        this.http.post<{ token: string; expiresAt: string }>(`${this.base}/admin/login`, {
          password,
        }),
      ),
    );
  }

  /** Swaps the current (still valid) admin JWT for one with a fresh 30 minutes. */
  adminRefresh(): Promise<{ token: string; expiresAt: string }> {
    return this.call(
      firstValueFrom(
        this.http.post<{ token: string; expiresAt: string }>(`${this.base}/admin/refresh`, {}),
      ),
    );
  }

  /** Invalidates the token on the server; the token is passed explicitly, it is already cleared locally. */
  adminLogout(token: string): Promise<void> {
    return this.call(
      firstValueFrom(
        this.http.post<void>(
          `${this.base}/admin/logout`,
          {},
          { headers: { Authorization: `Bearer ${token}` } },
        ),
      ),
    );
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
}
