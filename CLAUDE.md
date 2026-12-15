# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Ticket sales system for the HTL Leonding graduation ball (Maturaball). See `README.md` for the full feature spec: role-based access (Maturanten get early access, then students/teachers), cart, bank-transfer payment with manual organizer confirmation (Pending/Paid/Cancelled), table/seat reservations without double booking, and an admin dashboard.

## Repository layout

Three independent parts; there is no root build or workspace tooling.

- `backend/` – **active** Quarkus 3.40 REST API (Java 21, Maven, `quarkus-rest` + Jackson, Hibernate ORM Panache on in-memory H2, `quarkus-scheduler`). Package `org.acme.ball`.
- `frontend/` – **active** Angular 22 app (standalone components, signals, Vitest via `@angular/build:unit-test`). It is the Angular port of the prototype, wired to the backend.
- `Prototype/maturaball/` – buildless HTML/CSS/JS click-dummy (German UI). All logic lives in `dist/app.js`; state persists in `localStorage` under key `ueberholspur-demo-v1`. It is the visual and behavioural reference for `frontend/` (see the last section).
- `Old/` – a previous, much larger implementation (Turbo monorepo: Gradle/Quarkus server, five Angular/React clients, Keycloak, Postgres via Docker). Legacy reference only — don't modify it or build against it unless asked.


## Commands

Backend (http://localhost:8080; no Maven wrapper, use system `mvn`):

```sh
cd backend
mvn quarkus:dev                                         # dev mode with live reload
mvn test                                                # all tests (@QuarkusTest + RestAssured)
mvn test -Dtest=BallResourceTest#seatConflictIsRejectedAndCancellationReleasesSeats  # single test
mvn package
```

Frontend (http://localhost:4200):

```sh
cd frontend
npm install
npm start              # ng serve
npm run build
npm test               # ng test (Vitest)
npx ng test --watch=false --include src/app/core/booking.store.spec.ts  # single spec file
npx prettier --write src   # formatting: printWidth 100, single quotes
```

Prototype (http://127.0.0.1:4173, no install needed):

```sh
cd Prototype/maturaball
npm run dev                              # python3 static server on dist/
npm run check                            # syntax check of dist/app.js
node --test tests/booking.test.mjs       # booking/finance logic tests
node --test --test-name-pattern="Gastbuchung" tests/booking.test.mjs  # single test
```

## Project skill vs. current code

`.claude/skills/ticketing-dev/SKILL.md` (`ticketing-fullstack`) describes the **target** architecture and the domain rules to follow when building real features (server-side seat locking, hold expiry, idempotent payment confirmation, money never as `double`/`float`, entities mapped to record DTOs, 409 on seat conflicts). Its layout and commands don't match the repo yet. Go by the code wherever they differ:

- There's no `./mvnw`; use `mvn`.
- There's no `/api` dev proxy; the frontend uses an absolute URL plus CORS (see below).
- The backend package is `org.acme.ball`, not `com.yourorg.ticketing`.
- Panache is set up, but on an in-memory H2 database (rebuilt from `import.sql` on every start). Postgres, Redis, Testcontainers, Swagger and Tailwind aren't set up.
- Hold expiry covers seats only: an unconfirmed seated order holds its seats for `ball.reservation.timeout-minutes`. Unconfirmed standing orders hold their tickets until they are cancelled, as in the prototype.
- The frontend uses `core/`, `layout/` and `pages/` under `src/app/`, not `features/` or `shared/`.

## Architecture notes

- **Backend ↔ frontend wiring:** the frontend calls `http://localhost:8080/api` directly (the `API_BASE_URL` token in `frontend/src/app/core/api.service.ts`). There is no Angular dev proxy. Cross-origin access relies on Quarkus CORS in `backend/src/main/resources/application.properties`: origin `${BALL_PUBLIC_URL}` (default `http://localhost:4200`), methods `GET,POST,OPTIONS`, and the `idempotency-key` header. New HTTP methods, headers or origins need updating there. All endpoints use POST for state changes.
- **Backend layers:** `api` (thin JAX-RS resources + `ApiExceptionMapper`) → `service` (`OrderService`, `SeatService`, `AuthService`, `MailService`, `MailDeliveryService`, `MailTemplates`, `PaymentService`, `TicketService`, `QrCodeService`, `InventoryService`, `DatabaseResetService`, `SeatCleanupScheduler`; constructor injection, `@Transactional`) → `repository` (Panache repositories; all queries live here) → `entity` (`TicketCategory`, `BallTable`, `Seat`, `TicketOrder`, `AppUser`, `SentMail` + the enums). `dto` holds the records the frontend sees. `config.BallConfig` is a `@ConfigMapping` for the `ball.*` keys (payment data, hold timeout, graduating enrollment year, max per order).
- **Data:** H2 in memory, `schema-management.strategy=drop-and-create`. `src/main/resources/import.sql` seeds the two ticket categories (Standard-Ticket 35 €/600, Sitzplatz-Ticket 45 €/96), 3 halls × 4 tables × 8 seats, two committee `ADMIN` accounts. There are no sample bookings: the app runs in live mode. Seed rows use ids < 1000; the identity columns restart at 1000 (entities use `IDENTITY`, not pooled sequences, so a demo reset can't produce duplicate ids). `DatabaseResetService` truncates every table and re-runs `import.sql` (Hibernate `SchemaManager.truncateMappedObjects()`); it is only reachable through `POST /api/test/reset`, a resource in `src/test` that never ships. **H2 is in memory: every restart loses all orders.** If you change an entity, update `import.sql` to match.
- **Printed tickets & payment:** an order may add printed tickets to pick up (`printed`, surcharge `ball.printed-ticket-fee` = 1.50 € per ticket, stored as `printFee` and included in `amount`; the buyer must choose in checkout step 3). Payment is by transfer/GiroCode or cash at the ticket sale; `POST /api/admin/orders/<id>/payment?method=transfer|cash` records `paidAt` and `paymentMethod`. The admin panel has two tabs: overview (ticket counts per category, seat plan coloured by order status) and orders (view tabs all/paid/payment/email, actions confirm payment/cancel).
- **Concurrency:** placing an order first takes a row lock on its `ticket_category`, then on the requested `seat` rows (in id order), so an availability check and the insert that follows it happen as one step. `Seat` also has a `@Version` column.
- **API conventions:** `ApiException` becomes `{code, message, seats?}` with the matching HTTP status, e.g. 409 `SEAT_TAKEN` / `STANDING_UNAVAILABLE` / `ALREADY_PROCESSED`, or 403 `LOGIN_REQUIRED`. Enums serialise in lowercase (`standing`, `paid`, …). Amounts are `BigDecimal` euros. `POST /api/orders` accepts an `Idempotency-Key` header. Tests call `POST /api/test/reset` in `@BeforeEach` because the state is shared. Admin endpoints are still unauthenticated. Mail errors are `MailDeliveryException` → 503 `MAIL_NOT_CONFIGURED` / `MAIL_AUTH_FAILED` or 502 `MAIL_FAILED`.
- **Order lifecycle:** `email` (unverified) → `payment` (verified, payment mail sent) → `paid` (an admin records the transfer). Any of these can become `cancelled`. Every non-cancelled order holds its tickets. Seats go `FREE` → `RESERVED` (with `reservedUntil`) → `BOOKED` on verification. `SeatCleanupScheduler` (every `ball.reservation.cleanup-interval`; disabled in tests, which call `SeatService.releaseExpired(Instant)` directly) frees expired reservations and cancels their orders. Verifying such an order returns 409 `RESERVATION_EXPIRED`. Verification also stores a payment reference (`BALL-2026-<id>`), and from then on `OrderDto.payment` carries IBAN, BIC, recipient, amount, `purpose` (Verwendungszweck = name + booking number) and the EPC069-12 GiroCode payload (remittance text transliterated to ASCII, so the QR needs no ECI header); the PNG is served at `GET /api/orders/<id>/payment-qr`. Bank data comes from `BALL_BANK_RECIPIENT`/`BALL_BANK_IBAN`/`BALL_BANK_BIC` (defaults in `application.properties`). Login confirmation upserts an `AppUser` whose role comes from the address: `[a-z]{2}\d{6}@htl-leonding.ac.at` → student (graduating if the 2 digits after the letters equal `ball.graduating-enrollment-year`), `vorname.nachname@…` → teacher, else guest. Login requests return 204 only; the login token (`SentMail.id`) is only ever in the e-mailed link `#login/<token>`.
- **E-mail (live, no simulation):** `MailDeliveryService` sends synchronously via Gmail SMTP (`ReactiveMailer`, awaited with a timeout) using `GMAIL_USER`/`GMAIL_APP_PASSWORD` from env or `backend/.env`; missing or placeholder values log a warning at startup and make orders/logins fail with 503 before anything is booked. `MailService` renders (`MailTemplates`), logs (`SentMail`) and sends. The order confirmation mail is sent after the order commits (so the category lock isn't held during SMTP); if it fails the order is cancelled and its idempotency key cleared. Invoice (on verify) and ticket mail (on `markPaid`) are sent inside the transaction, so a failure rolls the step back; those orders are row-locked (`findByCodeForUpdate`) so concurrent clicks can't send twice. QR codes (tickets, EPC payment) are inline `cid:` images from `QrCodeService` (ZXing). Tests use `MockMailbox`; `MailNotConfiguredTest`/`MailSmtpFailureTest` cover the failure paths.
- **Frontend state:** signal-based root services in `core/`: `InventoryStore`, `BookingStore` (the 4-step wizard), `AdminStore`, `SessionService`, `ModalService` and `ToastService`. `SessionService` keeps the login and the ids of orders placed in this browser in localStorage (the ids scope "Meine Tickets"); a `storage` listener carries a login made in the e-mail link's tab back to the tab that requested it.
- **Routing:** hash location (`#tickets`, `#order/<id>`, `#order/<id>?confirm=1` = confirmation link, `#login/<token>` = login link), so the prototype's plain `href="#…"` links work unchanged. Route resolvers load data before a page appears, which is why there is no loading UI. Resolvers never reject; pages show the prototype's `.empty`/`.notice` blocks when data is missing. On every navigation `App` closes the dialog, scrolls to the top and focuses `<main>`.
- **Keeping the markup identical to the prototype:**
  - Global CSS is `src/styles.css` + `src/responsive.css`, copied verbatim. Only the asset `url()`s were changed to `/assets/…`. Static files live in `public/assets/`.
  - Component hosts use `display: contents`.
  - Icons, brand and status badges are attribute-selector directives/components (`svg[ballIcon]`, `a[ballBrand]`, `span[ballStatusBadge]`), so they add no wrapper elements.
  - All dialog markup lives in the single `modal-host.component.ts` template, because the CSS has child selectors such as `.modal>.eyebrow`, `.metric>.icon` and `.form-grid>*`. Don't wrap those children in component elements.
  - Angular drops whitespace-only text between elements. Where the prototype relies on such a space, use `&ngsp;` (one case: the header ticket button).
  - Forms rely on native validation. Don't import `FormsModule` (it adds `novalidate`).
- **Prototype tests:** `tests/booking.test.mjs` loads `dist/app.js` into a `node:vm` context with stubbed DOM/storage and calls its top-level functions (`placeOrder`, `verifyOrder`, `adminStats`, …) by name. Renaming or restructuring those globals in `app.js` breaks the tests. The same checks are ported to `backend/src/test/.../BallResourceTest.java` and `frontend/src/app/core/*.spec.ts`.

# The `prototype/` folder is the source of truth for UI and styling. When migrating or building features in `frontend/`, replicate the exact layout, CSS, and visual appearance from `prototype/` without altering the design.

# Never read, grep, or inspect any files inside the Old/ directory unless I explicitly ask you to.