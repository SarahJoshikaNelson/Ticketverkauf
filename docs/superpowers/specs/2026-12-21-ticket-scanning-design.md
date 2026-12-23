# Ticket scanning at the entrance (Issue #36) — Design

## Intent

On the night of the ball, door staff scan each guest's ticket QR code with their phone. They see
at once whether the ticket gets in. Each ticket gets in only once, so forwarded screenshots or
copies are caught.

## Goals

- Live check of a scanned QR token against the server: `valid`, `already_used` (with time),
  `cancelled`, `unknown`.
- The first valid scan checks the ticket in; every later scan reports `already_used`.
- Two phones scanning the same ticket at the same moment: exactly one gets `valid`.
- Scanner page in the existing Angular frontend, usable in a phone browser (iPhone and Android).
- Access through a new `ball-scanner` role. Admins can scan too.

## Non-goals

- Offline mode (the entrance has reliable internet).
- Typing in a ticket number by hand when a QR code is unreadable. Noted for later, not planned now.
- Undoing a check-in, scan statistics, admin view of who is checked in.
- A separate scanner app.

## Anti-goals

- A ticket that can be checked in twice (race between two phones).
- Door helpers who can reach the admin dashboard.
- Scanner UI that breaks the prototype's look.

## Constraints

- QR content stays as it is: only the random `qrToken` (UUID), see `TicketService.qrPayload`.
- Tickets only exist for paid orders. A paid order can still be cancelled later, and its ticket rows
  stay, so the check must look at `order.status`.
- Camera access (`getUserMedia`) needs HTTPS: on a phone, use the tunnel as for other phone tests.
- Roles come only from configured e-mail lists, never from token roles (`AdminUsersAugmentor`).
- New HTTP paths need nothing extra in CORS (POST is allowed); the frontend goes through the `/api`
  proxy.

## Approaches (QR decoding in the browser)

1. **Native `BarcodeDetector`.** No dependency, but iOS browsers may not have it. Rejected: many
   helpers have iPhones.
2. **`barcode-detector` npm package — chosen.** The same standard API. It uses the native detector
   where one exists, otherwise a zxing WebAssembly decoder. The app runs the camera with
   `getUserMedia` and decodes video frames a few times per second. It's maintained, has no UI of its
   own, and can be dropped later without code changes. Approved as the one new dependency (latest
   stable version).
3. **`qr-scanner` / `html5-qrcode`.** Ready-made widgets with their own markup and styles that clash
   with the prototype look, and they are less actively maintained. Rejected.

## Decided

- Role `ball-scanner` from a new config list `ball.keycloak.scanner-users` (`SCANNER_USERS`), with
  the same matching rules as `ADMIN_USERS` (email / upn / preferred_username). Admins also pass the
  scanner checks.
- `GET /api/me` reports `isScanner` (true for scanners and admins).
- Navbar: a "Scanner" link next to `Admin-Panel` in the header (desktop and mobile menu), shown only
  when `isScanner`. Route `#scanner` with a guard like `adminGuard`.
- Backend: `Ticket.checkedInAt` (`Instant`, nullable). `POST /api/scanner/check-in` with body
  `{token}`, restricted to `ball-scanner` / `ball-admin` (HTTP permission on `/api/scanner/*` and
  `@RolesAllowed`).
- Check-in is one atomic step: the ticket row is locked (`PESSIMISTIC_WRITE`, the project's usual
  pattern, cf. `findByCodeForUpdate`), then checked and stamped in the same transaction. A second
  scan waits for the lock and then sees `checkedInAt` set, so it reports `already_used`.
- Response (HTTP 200 for all four outcomes, since a scan result is not an error):
  `{result, ticketNumber?, category?, seatLabel?, name?, checkedInAt?}`.

## Builder's calls (proposed, open to correction)

- Result screen: a large coloured status (green valid, red cancelled/unknown, orange already used)
  with the ticket number, standard/seated, hall and table, and the order's name, so staff can match
  the person. It stays until tapped ("Nächster Scan"), so a result is never missed.
- The same token is ignored while its result is still on screen (no double request from one phone).
- Camera: rear camera (`facingMode: environment`). Clear messages for denied permission, no camera,
  and network errors ("Keine Verbindung – nochmal scannen").
- Styling reuses the prototype's classes (`.notice`, buttons, badges); no new global look.
- Tests: backend `@QuarkusTest` for all four outcomes, role access (401/403), and concurrent check-in
  (exactly one `valid`); frontend specs for the nav link visibility and the guard.
- In dev mode the `checked_in_at` column is added by schema `update` (nullable), so `backend/data/`
  need not be deleted.

## Changes while building (2026-12-23)

These override the sections above.

- **Decoder:** the `barcode-detector` ponyfill always decodes with zxing and never uses the browser's
  native detector, so all phones behave the same. The `.wasm` is served from our own app, not the
  package's default CDN, and loads only on the scanner page.
- **Several codes in one frame:** nothing is sent; the page shows "Nur ein Ticket vor die Kamera
  halten." One order mail can hold six codes, and staff could not tell which one was checked in. The
  preview shows the whole camera frame for the same reason.
- **Lost answer:** if a request got no answer (status 0, 502, 504) and the rescan says
  `already_used`, the page adds "Die Antwort des vorigen Scans ging verloren – Uhrzeit prüfen." The
  result itself stays `already_used`. A check-in without an answer is given up after 10 s.
- **Date:** `already_used` shows the date if the scan was not today.
- **Login (`AuthService`, all HTL users):** only a 4xx from Keycloak ends the session. A network drop
  keeps the tokens and retries. The scanner renews an expired token before it sends a check-in.
- **Camera:** restarts when the page becomes visible again, because phones may leave the picture
  frozen after a lock or app switch.
- **Navbar:** tighter on desktop, only when the Scanner link is shown.
