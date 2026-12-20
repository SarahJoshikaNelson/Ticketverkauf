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
  /** Secret that lets this browser (and the e-mail links) open the order again. */
  accessToken?: string;
  /** Regular price per ticket; `studentTickets` of them at `studentUnitPrice` (HTL student). */
  unitPrice: number;
  studentTickets: number;
  studentUnitPrice?: number;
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
  /** HTL Keycloak realm and the public client the app logs in with. */
  keycloakIssuer: string;
  keycloakClientId: string;
}

/** Login state from `GET me` (guests: `authenticated: false`, never a 401). */
export interface Me {
  authenticated: boolean;
  /** `htl` (Keycloak) or `guest` (guest account with e-mail + password). */
  accountType?: 'htl' | 'guest';
  username?: string;
  name?: string;
  email?: string;
  /** The account's e-mail is listed in ADMIN_USERS (checked by the backend). */
  isAdmin: boolean;
  /** Signed in and the one 23 € student ticket not used yet. */
  canBuyStudentTicket: boolean;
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
  /** Regular prices plus `standingStudent`: one standard ticket per HTL account. */
  prices: Record<TicketType, number> & { standingStudent: number };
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
  /** `htl` or `guest` account. */
  accountType?: 'htl' | 'guest';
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
  /** Use the HTL student price for one standard ticket (signed in, once per account). */
  studentDiscount: boolean;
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
  /** Browser session holding the seats (`POST seats/hold`); its hold becomes the reservation. */
  clientToken: string;
  /** One standard ticket at the student price (the server checks login and the once-per-account rule). */
  studentDiscount: boolean;
}
