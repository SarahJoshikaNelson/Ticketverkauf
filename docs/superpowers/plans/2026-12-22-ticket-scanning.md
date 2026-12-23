# Ticket Scanning at the Entrance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Door staff with the `ball-scanner` role scan ticket QR codes on a phone. The server checks
each ticket in once and reports `valid` / `already_used` / `cancelled` / `unknown`.

**Architecture:** A new role from `SCANNER_USERS`, granted by the existing `AdminUsersAugmentor`
(admins get it too). `POST /api/scanner/check-in` locks the ticket row, checks it and stamps
`Ticket.checkedInAt`. A hidden `#scanner` page in the Angular app reads the QR code from the rear
camera with the `barcode-detector` package and shows the server's answer.

**Tech Stack:** Quarkus 3.40 (Java 21, Panache, H2, quarkus-oidc), Angular 22 (signals, Vitest),
npm `barcode-detector` (latest stable).

**Spec:** `docs/superpowers/specs/2026-12-21-ticket-scanning-design.md`

## Global Constraints

- QR content is unchanged: only `Ticket.qrToken` (`TicketService.qrPayload`).
- Roles come only from the configured e-mail lists, never from token roles.
- Role name `ball-scanner`; config key `ball.keycloak.scanner-users`, env `SCANNER_USERS`.
- Admins (`ADMIN_USERS`) also have `ball-scanner`.
- Endpoint `POST /api/scanner/check-in`, body `{"token": "<qrToken>"}`, HTTP 200 for all four results.
- Result values (lowercase JSON): `valid`, `already_used`, `cancelled`, `unknown`.
- Live only, no offline mode. No manual ticket-number entry (deferred).
- One new dependency only: `barcode-detector` in `frontend/package.json`.
- UI copy in German. New styles go in `frontend/src/polish.css`, never in `styles.css`/`responsive.css`;
  animations opacity/transform only and off under `prefers-reduced-motion`.
- Don't import `FormsModule`. Component hosts use `display: contents`.
- No commits without the user's OK, and never a `Co-Authored-By` trailer.

## Review Focus

- Garbage in the QR code (a URL, empty string, 5 kB of text, another event's QR): expect `unknown`,
  never 400/500. Test in Task 2.
- The same phone reading the same code in many frames: expect exactly one request while the result is
  shown. Test in Task 4.
- Network drop mid-scan: expect "Keine Verbindung – nochmal scannen", and the scanner keeps working
  after "Nächster Scan". Test in Task 4.
- A scanner whose login expired (401): expect the existing interceptor to end the session and the page
  to show a "bitte neu anmelden" notice, not a silent failure. Test in Task 4.
- Order paid, then cancelled: expect `cancelled` even if the ticket was never scanned, and also after
  it was scanned. Test in Task 2.

---

### Task 1: Scanner role and `isScanner` in `GET /api/me`

**Files:**
- Modify: `backend/src/main/java/org/acme/ball/config/BallConfig.java`
- Modify: `backend/src/main/java/org/acme/ball/api/AdminUsersAugmentor.java`
- Modify: `backend/src/main/java/org/acme/ball/api/CurrentAccount.java`
- Modify: `backend/src/main/java/org/acme/ball/dto/MeDto.java`
- Modify: `backend/src/main/java/org/acme/ball/api/MeResource.java`
- Modify: `backend/src/main/resources/application.properties`
- Test: `backend/src/test/java/org/acme/ball/ScannerTest.java` (new)

**Interfaces:**
- Produces: `AdminUsersAugmentor.SCANNER_ROLE = "ball-scanner"`; `CurrentAccount.isScanner(): boolean`;
  `MeDto` gains `@JsonProperty("isScanner") boolean scanner` (after `admin`);
  `BallConfig.Keycloak.scannerUsers(): Optional<List<String>>`.

- [ ] **Step 1: Write failing tests in `ScannerTest`** (`@QuarkusTest`, `@QuarkusTestResource(OidcWiremockTestResource.class)` as in `KeycloakTest`, reset via `POST /api/test/reset` in `@BeforeEach`). Add `%test.ball.keycloak.scanner-users=einlass@htl-leonding.ac.at` to `application.properties`.
  - `scannerListedInScannerUsersIsReportedAsScanner`: `GET /api/me` with `AdminAuth.token("einlass@htl-leonding.ac.at")` → `isScanner == true`, `isAdmin == false`.
  - `adminsAreScannersToo`: with `AdminAuth.adminToken()` → `isScanner == true`, `isAdmin == true`.
  - `otherAccountsAndGuestsAreNoScanners`: an unlisted student token and no token → `isScanner == false`.
  - `scannerCannotOpenAdminEndpoints`: scanner token on `GET /api/admin/orders` → 403.
  - Check `AdminAuth.token`'s parameter (username vs. e-mail claim) and build the token the same way `KeycloakTest.onlyEmailsListedInAdminUsersGetIntoTheAdminPanel` does.

- [ ] **Step 2: Run** `cd backend && mvn test -Dtest=ScannerTest` → FAIL (no `isScanner`).

- [ ] **Step 3: Implement.**
  - `BallConfig.Keycloak.scannerUsers()` next to `adminUsers()`; property `ball.keycloak.scanner-users=${SCANNER_USERS:}` with a comment like the admin one.
  - `AdminUsersAugmentor`: pull the existing set + local-part matching into a private static helper class (e.g. `AccountList`, built from an `Optional<List<String>>`, method `matches(SecurityIdentity)`), one instance for admins and one for scanners. Admin match adds `ROLE` and `SCANNER_ROLE`; scanner match adds `SCANNER_ROLE`. Keep the matching rules exactly as now (email, then upn, then preferred_username / local part). Update the class Javadoc.
  - `CurrentAccount.isScanner()` mirrors `isAdmin()` with `SCANNER_ROLE`.
  - `MeResource`: HTL → `account.isScanner()`; guest and anonymous → `false`. Update the `MeDto` Javadoc.
  - HTTP permission: `quarkus.http.auth.permission.scanner.paths=/api/scanner,/api/scanner/*`, policy `scanner-only` with `roles-allowed=ball-scanner`.

- [ ] **Step 4: Run** `mvn test -Dtest=ScannerTest+KeycloakTest` → PASS.

- [ ] **Step 5: Commit** (after user OK): `feat(backend): ball-scanner role from SCANNER_USERS`.

---

### Task 2: Check-in endpoint

**Files:**
- Modify: `backend/src/main/java/org/acme/ball/entity/Ticket.java`
- Modify: `backend/src/main/java/org/acme/ball/repository/TicketRepository.java`
- Modify: `backend/src/main/java/org/acme/ball/service/TicketService.java`
- Create: `backend/src/main/java/org/acme/ball/entity/CheckInResult.java`
- Create: `backend/src/main/java/org/acme/ball/dto/CheckInDto.java`, `backend/src/main/java/org/acme/ball/dto/CheckInRequest.java`
- Create: `backend/src/main/java/org/acme/ball/api/ScannerResource.java`
- Test: `backend/src/test/java/org/acme/ball/ScannerTest.java`, `backend/src/test/java/org/acme/ball/ConcurrencyTest.java`

**Interfaces:**
- Consumes: `AdminUsersAugmentor.SCANNER_ROLE` (Task 1).
- Produces:
  - `Ticket.checkedInAt: Instant` (column `checked_in_at`, nullable).
  - `enum CheckInResult { @JsonProperty("valid") VALID, @JsonProperty("already_used") ALREADY_USED, @JsonProperty("cancelled") CANCELLED, @JsonProperty("unknown") UNKNOWN }`.
  - `record CheckInRequest(String token)`.
  - `@JsonInclude(NON_NULL) record CheckInDto(CheckInResult result, String ticketNumber, TicketType category, String seatLabel, String name, Instant checkedInAt)`; `unknown` carries only `result`.
  - `TicketRepository.findByTokenForUpdate(String token): Optional<Ticket>` (`PESSIMISTIC_WRITE`, ticket row only, no fetch joins).
  - `@Transactional TicketService.checkIn(String token, Instant now): CheckInDto`.
  - `ScannerResource`: `@Path("/api/scanner")`, `@RolesAllowed(AdminUsersAugmentor.SCANNER_ROLE)`, `@POST @Path("/check-in") CheckInDto checkIn(CheckInRequest body)`.

- [ ] **Step 1: Write failing tests** in `ScannerTest`. A helper pays an order through the existing flow (copy the place → verify → `POST /api/admin/orders/<id>/payment` steps from `BallResourceTest`) and reads the token from the DB (`Ticket.find("ticketNumber", "CARS-0001")` in a `@Transactional` helper or `QuarkusTransaction`), since no API exposes it.
  - `firstScanIsValidSecondIsAlreadyUsed`: first → `result == "valid"`, `ticketNumber == "CARS-0001"`, `name` = order name, `checkedInAt` set. Second → `"already_used"` with the same `checkedInAt`.
  - `seatedTicketShowsHallAndTable`: a seated ticket → `category == "seated"`, `seatLabel` like `"Bildersaal · Tisch 4"`.
  - `cancelledOrderTicketIsCancelled`: pay, cancel via `POST /api/admin/orders/<id>/cancel` → `"cancelled"`; also when it was checked in before cancelling.
  - `unknownAndGarbageTokens`: random UUID, `""`, `null` body field, `"https://example.com"`, a 5000-char string → 200 `"unknown"` and no other fields.
  - `checkInNeedsScannerRole`: no token → 401; unlisted student → 403; scanner and admin → 200.
- [ ] Add `parallelScansOfOneTicketCheckInExactlyOnce` to `ConcurrencyTest`: 10 parallel check-ins of one token (its ExecutorService + CountDownLatch pattern) → exactly one `valid`, nine `already_used`, all 200 (or 503 `TRY_AGAIN` allowed, never 500; assert exactly one `valid`).

- [ ] **Step 2: Run** `mvn test -Dtest=ScannerTest+ConcurrencyTest` → FAIL.

- [ ] **Step 3: Implement.**
  - `checkIn` order of checks: blank/null token or longer than 36 chars → `UNKNOWN` without a query; no row → `UNKNOWN`; `order.status == CANCELLED` → `CANCELLED`; `checkedInAt != null` → `ALREADY_USED` (keep the stored time); else set `checkedInAt = now` → `VALID`.
  - `seatLabel` via the existing `TicketService.label(seat)`; `name` from `ticket.order.name`.
  - The resource passes `Instant.now()`.
  - Update the Ticket/TicketService Javadocs (they describe the identities; add the check-in).

- [ ] **Step 4: Run** `mvn test` (whole suite) → PASS.

- [ ] **Step 5: Commit** (after user OK): `feat(backend): ticket check-in endpoint`.

---

### Task 3: Frontend role, guard, nav link and route

**Files:**
- Modify: `frontend/src/app/core/models.ts`, `frontend/src/app/core/auth.service.ts`
- Modify: `frontend/src/app/app.routes.ts`, `frontend/src/app/layout/header.component.ts`
- Create: `frontend/src/app/pages/scanner.page.ts` (empty shell here, filled in Task 4)
- Test: `frontend/src/app/layout/header.component.spec.ts`, `frontend/src/app/core/auth.service.spec.ts`

**Interfaces:**
- Consumes: `GET /api/me` → `isScanner` (Task 1).
- Produces: `Me.isScanner?: boolean`; `AuthService.isScanner: Signal<boolean>` (same conditions as `isAdmin`, with `me.isScanner === true`); exported `scannerGuard: CanActivateFn` in `app.routes.ts`; route `scanner` → `ScannerPage`, title `Einlass-Scanner · HTL Leonding`.

- [ ] **Step 1: Write failing specs.**
  - `auth.service.spec.ts`: `isScanner` true only with an HTL login and `me.isScanner === true`; false for guests.
  - `header.component.spec.ts`: `a[href="#scanner"]` absent for a normal user and logged out; present (desktop and mobile nav) when `isScanner: true`; an admin with `isScanner: true` sees both links.
  - Guard test (next to the existing `adminGuard` usage): non-scanner → redirect to `/home` with toast; scanner → `true`.

- [ ] **Step 2: Run** `cd frontend && npx ng test --watch=false --include src/app/layout/header.component.spec.ts --include src/app/core/auth.service.spec.ts` → FAIL.

- [ ] **Step 3: Implement.**
  - Header: `@if (auth.isScanner()) { <a href="#scanner" …>Scanner</a> }` right after the `Admin-Panel` link, in both navs; `active() === 'scanner'` set the same way as for `admin`.
  - Guard toasts: logged in → `Der Scanner ist nur für das Einlass-Team freigeschaltet.`; logged out → `Der Scanner ist nur für angemeldete Einlass-Helfer.`

- [ ] **Step 4: Run** the specs → PASS; `npm run build` → no errors.

- [ ] **Step 5: Commit** (after user OK): `feat(frontend): scanner nav link, guard and route`.

---

### Task 4: Scanner page

**Files:**
- Modify: `frontend/package.json` (+ lockfile): `npm install barcode-detector@latest`
- Modify: `frontend/src/app/core/api.service.ts`, `frontend/src/app/core/models.ts`
- Modify: `frontend/src/app/pages/scanner.page.ts`, `frontend/src/polish.css`
- Test: `frontend/src/app/pages/scanner.page.spec.ts` (new)

**Interfaces:**
- Consumes: `POST /api/scanner/check-in` (Task 2), route and guard (Task 3).
- Produces: `CheckInResult = 'valid' | 'already_used' | 'cancelled' | 'unknown'`; `interface CheckIn { result: CheckInResult; ticketNumber?: string; category?: TicketType; seatLabel?: string; name?: string; checkedInAt?: string }`; `ApiService.checkIn(token: string): Promise<CheckIn>` (same `call(firstValueFrom(...))` pattern as the other methods); `ScannerPage.handleScan(raw: string): Promise<void>` (public, called by the camera loop and by tests).

- [ ] **Step 1: Write failing specs** (mock `ApiService.checkIn`; don't start the camera in tests):
  - `valid result shows Gültig, ticket number, Tisch and name`.
  - `already_used shows Bereits eingelassen um HH:MM` (Vienna time, from `checkedInAt`).
  - `cancelled shows Storniert`; `unknown shows Ungültiges Ticket`.
  - `same token while a result is shown sends one request`: `handleScan('a')` twice → `checkIn` called once; after clicking `Nächster Scan`, `handleScan('a')` sends again.
  - `network error shows Keine Verbindung – nochmal scannen` (reject with `status: 0`), then `Nächster Scan` returns to scanning.
  - `401/403 shows a notice to log in again`.
  - `without navigator.mediaDevices shows Kamera nicht verfügbar`.

- [ ] **Step 2: Run** `npx ng test --watch=false --include src/app/pages/scanner.page.spec.ts` → FAIL.

- [ ] **Step 3: Implement `ScannerPage`.**
  - Camera: `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })` into a muted, `playsinline` `<video>`, started in `afterNextRender`. Stop all tracks and the loop in `ngOnDestroy`.
  - Decoding: `BarcodeDetector` from the package's ponyfill entry (check its README for the export path of the installed version), `formats: ['qr_code']`; detect on the video every 250 ms while no request is running and no result is shown; take the first barcode's `rawValue`.
  - States as signals: `scanning` → `checking` → `result | error`. "Nächster Scan" goes back to `scanning`.
  - Errors: `NotAllowedError` → `Kamerazugriff verweigert – bitte in den Browser-Einstellungen erlauben.`; no `mediaDevices` (also plain HTTP) → `Kamera nicht verfügbar (HTTPS nötig).`
  - Markup: page wrapper like `admin.page.ts`; result card with a large status line, ticket number, `Standard` / `Sitzplatz` + `seatLabel`, name; errors as the prototype's `.notice`; buttons with the prototype's button classes.
  - `polish.css`: video box (full width, max ~480px, rounded like cards), result colours: green `valid`, orange `already_used`, red `cancelled`/`unknown`, taken from existing CSS variables in `styles.css`. Optional fade-in only under `prefers-reduced-motion: no-preference`.

- [ ] **Step 4: Run** `npm test` → PASS; `npm run build` → no errors; `npx prettier --write src`.

- [ ] **Step 5: Manual check on a phone:** start both apps, tunnel, log in with a `SCANNER_USERS` account, pay a test order, scan its QR from the ticket mail. Expect valid, then already used. Try one iPhone and one Android if available.

- [ ] **Step 6: Commit** (after user OK): `feat(frontend): QR scanner page`.

---

### Task 5: Docs

**Files:**
- Modify: `CLAUDE.md`, `backend/.env.example` (only if it exists)

- [ ] **Step 1:** In `CLAUDE.md`, replace "There is deliberately no digital check-in." with a short description of the check-in (`checkedInAt`, `POST /api/scanner/check-in`, the four results, row lock). Add `SCANNER_USERS` / `ball-scanner` / `isScanner` / `scannerGuard` / `#scanner` in the Login section. Add `ScannerResource` to the backend layer list.
- [ ] **Step 2:** Add `SCANNER_USERS=` to `backend/.env.example` if the file exists.
- [ ] **Step 3: Commit** (after user OK): `docs: ticket scanning`.
