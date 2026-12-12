export type TicketType = 'standing' | 'seated';
export type OrderStatus = 'email' | 'payment' | 'paid' | 'cancelled';
export type BookingMode = 'guest' | 'student';

/** `hall` is 0-based, `table` and `seat` are 1-based. */
export interface Seat {
  hall: number;
  table: number;
  seat: number;
}

export interface Order {
  id: string;
  name: string;
  email: string;
  mode: BookingMode;
  type: TicketType;
  qty: number;
  seats: Seat[];
  /** Euros. Computed by the server from its price list. */
  amount: number;
  status: OrderStatus;
  created: string;
  /** Sample booking (only visible in the admin area). */
  seed: boolean;
}

export interface Mail {
  id: string;
  kind: 'verify' | 'payment' | 'login';
  email: string;
  name?: string;
  orderId?: string;
  created: string;
  used: boolean;
}

export interface Inventory {
  halls: string[];
  prices: Record<TicketType, number>;
  standingCapacity: number;
  tablesPerHall: number;
  seatsPerTable: number;
  maxPerOrder: number;
  /** Tickets held by all non-cancelled standing orders, verified or not. */
  standingReserved: number;
  occupiedSeats: Seat[];
}

export interface User {
  name: string;
  email: string;
}

export interface Draft {
  type: TicketType;
  qty: number;
  seats: Seat[];
  hall: number;
  mode: BookingMode;
  name: string;
  email: string;
  consent: boolean;
}

export interface CreateOrderRequest {
  name: string;
  email: string;
  mode: BookingMode;
  type: TicketType;
  qty: number;
  seats: Seat[];
  consent: boolean;
}
