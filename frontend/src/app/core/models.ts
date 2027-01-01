export type TicketType = 'standing' | 'seated';
export type OrderStatus = 'email' | 'payment' | 'paid' | 'cancelled';
export type BookingMode = 'guest' | 'student';
/**
 * `committee`: Maturaball committee, nothing paid (tickets are still mailed, 0 € revenue).
 * The Vorball only uses `transfer`.
 */
export type PaymentMethod = 'transfer' | 'cash' | 'committee';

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
  /** All tickets: `standingQty` + `seatedQty` (one order may contain both kinds). */
  qty: number;
  standingQty: number;
  /** One seat ticket per entry of `seats`. */
  seatedQty: number;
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
  /** Price per standard ticket (absent without standard tickets); `studentTickets` of them at `studentUnitPrice`. */
  standingUnitPrice?: number;
  /** All seat surcharges (absent without seats); per hall in `seatLines`. */
  seatedAmount?: number;
  seatLines?: SeatLine[];
  /** Tickets issued when paid: one per standard ticket (seats attached), plus a seat card per extra seat. */
  cards?: number;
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
  /** Six-digit number: printed cards `000001`… (like the print shop's cards), digital-only from `001001`. */
  ticketNumber: string;
  category: TicketType;
  seat?: Seat;
  seatLabel?: string;
  /** A printed ball card belongs to this ticket (same identity, one admission). */
  printedTicket: boolean;
}

export type PresaleStatus = 'NOT_STARTED' | 'ACTIVE' | 'ENDED';

/**
 * Who may buy: nobody (`COMING_SOON`), only with a one-time presale invite link (`PRESALE`,
 * Maturantinnen und Maturanten) or everyone (`PUBLIC`). Switched in the admin panel.
 */
export type SaleMode = 'COMING_SOON' | 'PRESALE' | 'PUBLIC';

/** `GET presale/validate`: does not use the link up; `used` when an order already used it. */
export interface PresaleValidation {
  valid: boolean;
  email?: string;
  used: boolean;
}

/** A presale invite in the admin list. */
export interface PresaleToken {
  id: number;
  email: string;
  token: string;
  status: 'used' | 'unused';
  link: string;
  createdAt: string;
  usedAt?: string;
  /** Booking number of the order that used the link. */
  orderId?: string;
}

/** One address of an invite run. `resent`: the address still had an unused link, sent again. */
export interface PresaleInviteResult {
  email: string;
  status: 'sent' | 'resent' | 'invalid' | 'failed';
  message?: string;
}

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
  /** Absent from older backends: treated as `PUBLIC` (the backend enforces the mode anyway). */
  saleMode?: SaleMode;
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
  /** Door staff: listed in SCANNER_USERS or ADMIN_USERS (checked by the backend). */
  isScanner?: boolean;
  /** Signed in and the one 23 € student ticket not used yet. */
  canBuyStudentTicket: boolean;
}

/**
 * Finance overview from `GET admin/stats` (all euros computed by the server). `pendingRevenue` =
 * status `payment` (invoice sent, money outstanding); `expectedRevenue` = paid + pending;
 * `unconfirmedRevenue` = status `email` (not part of the expected revenue). Cancelled orders count nowhere.
 */
export interface AdminStats {
  paidRevenue: number;
  pendingRevenue: number;
  expectedRevenue: number;
  unconfirmedRevenue: number;
  ordersPaid: number;
  ordersAwaitingPayment: number;
  ordersUnconfirmed: number;
  ordersCancelled: number;
  categories: AdminCategoryStats[];
  printed: {
    fee: number;
    tickets: number;
    paidTickets: number;
    paidRevenue: number;
    pendingRevenue: number;
  };
  /** Planned admission tickets (`TICKET_PLANNED_MAX`); the overview warns above it. */
  plannedTickets: number;
  /** Orders marked paid as "Komitee": their tickets count as paid, at 0 €. */
  committee: { orders: number; tickets: number; seats: number };
}

export interface AdminCategoryStats {
  type: TicketType;
  name: string;
  unitPrice: number;
  capacity: number;
  /** Tickets by order status. */
  paid: number;
  awaitingPayment: number;
  unconfirmed: number;
  free: number;
  paidRevenue: number;
  pendingRevenue: number;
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

/** Outcome of a ticket scan at the entrance. */
export type CheckInResult = 'valid' | 'already_used' | 'cancelled' | 'unknown';

/** Answer to a scan; `unknown` carries only the result. */
export interface CheckIn {
  result: CheckInResult;
  ticketNumber?: string;
  category?: TicketType;
  /** Only seated tickets. */
  seatLabel?: string;
  name?: string;
  /** When the ticket was let in (for `already_used`: the first scan). */
  checkedInAt?: string;
}

/** Seats of an order in one hall, with the surcharge per seat at the time of the order. */
export interface SeatLine {
  hall: number;
  hallName: string;
  qty: number;
  unitPrice: number;
}

export interface Prices {
  /** Admission ticket. */
  standing: number;
  /** One standard ticket per HTL account. */
  standingStudent: number;
  /** Evening box office, only shown (not sold online). */
  evening: number;
  /** Surcharge per seat, by hall index (`null` for a hall without sellable tables). */
  seats: (number | null)[];
}

export interface Inventory {
  halls: string[];
  prices: Prices;
  standingCapacity: number;
  tables: TableLayout[];
  /** Admission tickets per order. */
  maxPerOrder: number;
  /** Seats per order, in addition to the tickets (and only with at least one standard ticket). */
  maxSeatsPerOrder: number;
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

/** The booking in progress: standard tickets and seats can be combined in one order. */
export interface Draft {
  /** Standard tickets (0 when only seats are wanted). */
  standingQty: number;
  /** Chosen seats as a count per table (possibly in several halls); the server assigns them. */
  tables: TableSeats[];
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
  /** Standard tickets; together with the seats in `tables` at least 1 and at most `maxPerOrder` tickets. */
  standingQty: number;
  tables: TableSeats[];
  consent: boolean;
  printed: boolean;
  /** Browser session holding the seats (`POST seats/hold`); its hold becomes the reservation. */
  clientToken: string;
  /** One standard ticket at the student price (the server checks login and the once-per-account rule). */
  studentDiscount: boolean;
  /** One-time presale invite token; required (and used up) while the sale mode is `PRESALE`. */
  presaleToken?: string;
}

// ---- Vorball am Empire (separate event, physical cards only) ---------------------------------

/** `event`: Vorball-Ticket (entry on the Vorball evening); `season`: Empire-Saison-Ticket (1× entry). */
export type VorballCategoryType = 'event' | 'season';

export interface VorballCategory {
  type: VorballCategoryType;
  name: string;
  description: string;
  /** Euros, from the server. */
  price: number;
  capacity: number;
  /** Held by non-cancelled orders (paid or awaiting payment). */
  reserved: number;
  remaining: number;
}

/** `GET vorball/availability`. */
export interface VorballAvailability {
  /** ISO date, e.g. `2027-02-27`. */
  date: string;
  venue: string;
  maxPerOrder: number;
  paymentDeadlineDays: number;
  categories: VorballCategory[];
}

/** `awaiting_email`: the confirmation link was mailed; payment details follow once it is clicked. */
export type VorballOrderStatus = 'awaiting_email' | 'awaiting_payment' | 'paid' | 'cancelled';

export interface VorballOrder {
  /** Reference code, e.g. `VORBALL-2026-7K3QX9` (also in the Verwendungszweck). */
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  quantityEvent: number;
  quantitySeason: number;
  unitPriceEvent: number;
  unitPriceSeason: number;
  totalAmount: number;
  status: VorballOrderStatus;
  /** The physical cards were handed out at HTL Leonding. */
  pickedUp: boolean;
  createdAt: string;
  paidAt?: string;
  paymentMethod?: PaymentMethod;
  pickedUpAt?: string;
  /** Only while awaiting payment. */
  paymentDueAt?: string;
  /** Only while the e-mail address is unconfirmed: the order is cancelled after it. */
  confirmBy?: string;
  /** Transfer details once the e-mail address is confirmed (and not cancelled). */
  payment?: Payment;
}

export interface CreateVorballOrderRequest {
  firstName: string;
  lastName: string;
  email: string;
  quantityEvent: number;
  quantitySeason: number;
  consent: boolean;
}

/** `GET admin/vorball/stats` (never mixed with the Maturaball's stats). */
export interface VorballStats {
  paidRevenue: number;
  pendingRevenue: number;
  ordersPaid: number;
  ordersAwaitingPayment: number;
  /** Orders whose e-mail address is not confirmed yet (not in `pendingRevenue`). */
  ordersAwaitingEmail: number;
  ordersCancelled: number;
  ordersPickedUp: number;
  cardsPickedUp: number;
  /** Paid cards not picked up yet. */
  cardsToHandOut: number;
  categories: {
    type: VorballCategoryType;
    name: string;
    price: number;
    capacity: number;
    paid: number;
    awaitingPayment: number;
    /** Cards held by orders with an unconfirmed e-mail address. */
    unconfirmed: number;
    remaining: number;
    paidRevenue: number;
    pendingRevenue: number;
  }[];
}
