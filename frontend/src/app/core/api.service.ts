import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CreateOrderRequest, Inventory, Order, PaymentMethod, Seat, User } from './models';

export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => 'http://localhost:8080/api',
});

/** Normalised backend error. `status` 0 means the server could not be reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly seats: Seat[] = [],
  ) {
    super(message);
  }

  static from(err: unknown): ApiError {
    if (err instanceof ApiError) return err;
    if (err instanceof HttpErrorResponse) {
      const body = err.error ?? {};
      return new ApiError(err.status, body.code ?? 'HTTP_' + err.status, body.message ?? err.message, body.seats ?? []);
    }
    return new ApiError(0, 'UNKNOWN', String(err));
  }
}

export const NETWORK_ERROR_MESSAGE = 'Der Server ist gerade nicht erreichbar. Bitte versuche es erneut.';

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

  inventory(): Promise<Inventory> {
    return this.call(firstValueFrom(this.http.get<Inventory>(`${this.base}/inventory`)));
  }

  createOrder(body: CreateOrderRequest, idempotencyKey: string): Promise<Order> {
    return this.call(
      firstValueFrom(
        this.http.post<Order>(`${this.base}/orders`, body, { headers: { 'Idempotency-Key': idempotencyKey } }),
      ),
    );
  }

  order(id: string): Promise<Order> {
    return this.call(firstValueFrom(this.http.get<Order>(`${this.base}/orders/${encodeURIComponent(id)}`)));
  }

  orders(ids: string[]): Promise<Order[]> {
    if (!ids.length) return Promise.resolve([]);
    const params = new HttpParams({ fromObject: { id: ids } });
    return this.call(firstValueFrom(this.http.get<Order[]>(`${this.base}/orders`, { params })));
  }

  verifyOrder(id: string): Promise<Order> {
    return this.call(
      firstValueFrom(this.http.post<Order>(`${this.base}/orders/${encodeURIComponent(id)}/verify`, {})),
    );
  }

  /** E-mails a one-time login link (`#login/<token>`) to the school address. */
  requestLogin(name: string, email: string): Promise<void> {
    return this.call(firstValueFrom(this.http.post<void>(`${this.base}/login-requests`, { name, email })));
  }

  confirmLogin(mailId: string): Promise<User> {
    return this.call(
      firstValueFrom(
        this.http.post<User>(`${this.base}/login-requests/${encodeURIComponent(mailId)}/confirm`, {}),
      ),
    );
  }

  /** URL of the GiroCode (EPC QR code) PNG for a confirmed order's bank transfer. */
  paymentQrUrl(orderId: string): string {
    return `${this.base}/orders/${encodeURIComponent(orderId)}/payment-qr`;
  }

  /** URL of a paid ticket's QR code image. */
  ticketQrUrl(orderId: string, ticketId: string): string {
    return `${this.base}/orders/${encodeURIComponent(orderId)}/tickets/${encodeURIComponent(ticketId)}/qr`;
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
      firstValueFrom(this.http.post<Order>(`${this.base}/admin/orders/${encodeURIComponent(id)}/cancel`, {})),
    );
  }

}
