export type TicketType = 'standing' | 'seated';
export type OrderStatus = 'email' | 'payment' | 'paid' | 'cancelled';
export type BookingMode = 'guest' | 'student';
export type PaymentMethod = 'transfer' | 'cash';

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
  /** Printed tickets to pick up, in addition to the digital ones. */
  printed: boolean;
  /** Euros. Surcharge for the printed tickets, included in `amount` (0 without). */
  printFee: number;
  /** Euros. Computed by the server from its price list, including `printFee`. */
  amount: number;
  status: OrderStatus;
  created: string;
  /** When the payment was recorded (status `paid`). */
  paidAt?: string;
  paymentMethod?: PaymentMethod;
  /** Bank-transfer details; present once the e-mail is confirmed (status `payment` or `paid`). */
  payment?: Payment;
  /** Admission tickets; present once the payment is recorded (status `paid`). */
  tickets?: Ticket[];
}

/** One admission ticket. Its QR code (PNG) is served at `orders/<order>/tickets/<id>/qr`. */
export interface Ticket {
  id: string;
  seat?: Seat;
  seatLabel?: string;
}

export interface Payment {
  iban: string;
  bic: string;
  recipient: string;
  /** Euros. */
  amount: number;
  /** Invoice number. */
  reference: string;
  /** Verwendungszweck: full name + booking number. */
  purpose: string;
  /** Text of an EPC069-12 ("GiroCode") QR code. */
  epcQrPayload: string;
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
  /** Euros per ticket for printed tickets. */
  printedTicketFee: number;
}

export interface User {
  name: string;
  email: string;
  /** Derived by the server from the school e-mail address. */
  role?: 'student' | 'teacher' | 'guest' | 'admin';
  isGraduatingClass?: boolean;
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
  /** Printed tickets (+ fee per ticket); `null` until the buyer has chosen. */
  printed: boolean | null;
}

export interface CreateOrderRequest {
  name: string;
  email: string;
  mode: BookingMode;
  type: TicketType;
  qty: number;
  seats: Seat[];
  consent: boolean;
  printed: boolean;
}
