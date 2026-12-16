export type TicketType = 'standing' | 'seated';
export type OrderStatus = 'email' | 'payment' | 'paid' | 'cancelled';
export type BookingMode = 'guest' | 'student';
export type PaymentMethod = 'transfer' | 'cash';

/** A seat assigned by the server. `hall` is 0-based, `table` is the venue's table number. */
export interface Seat {
  hall: number;
  table: number;
  seat: number;
}

/** A number of seats at one table. Guests choose tables and counts; the server assigns the seats. */
export interface TableSeats {
  hall: number;
  table: number;
  qty: number;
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
  /** End of the payment deadline (ISO) while the order is unpaid (status `email`/`payment`). */
  paymentDueAt?: string;
  /** Admission tickets; present once the payment is recorded (status `paid`). */
  tickets?: Ticket[];
}

/**
 * One admission ticket, issued when the order is paid. Its QR code (PNG) is served at
 * `orders/<order>/tickets/<ticketNumber>/qr` and contains only a random token, never the number.
 */
export interface Ticket {
  /** Readable consecutive number (`CARS-0001`…), also on the printed ball card. */
  ticketNumber: string;
  category: TicketType;
  seat?: Seat;
  seatLabel?: string;
  /** A printed ball card belongs to this ticket (same identity, one admission). */
  printedTicket: boolean;
}

export type PresaleStatus = 'NOT_STARTED' | 'ACTIVE' | 'ENDED';

/** Public settings (`GET config`). Presale times are ISO, absent when not configured. */
export interface AppConfig {
  presaleStart?: string;
  presaleEnd?: string;
  presaleStatus: PresaleStatus;
  supportEmail: string;
  paymentDeadlineDays: number;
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

/**
 * A table in a hall plan. `x`/`y` is its centre in seat widths, `rotation` is clockwise in degrees,
 * `top`…`left` are the seats per side, numbered clockwise from the top-left. Tables that are not
 * `sellable` (e.g. the teachers' table) cannot be booked.
 */
export interface TableLayout {
  hall: number;
  number: number;
  label: string | null;
  sellable: boolean;
  x: number;
  y: number;
  rotation: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Inventory {
  halls: string[];
  prices: Record<TicketType, number>;
  standingCapacity: number;
  tables: TableLayout[];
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
  tables: TableSeats[];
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
  tables: TableSeats[];
  consent: boolean;
  printed: boolean;
  /** Browser session holding the seats (`POST seats/hold`); its hold becomes the reservation. */
  clientToken: string;
}
