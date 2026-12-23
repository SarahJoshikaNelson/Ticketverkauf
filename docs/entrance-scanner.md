# Entrance scanner

Door staff scan ticket QR codes at `#scanner` on their phone; the server checks each ticket in once (issue #36). How it works technically: `backend/CLAUDE.md` ("Tickets", "Login, admin and prices") and `frontend/CLAUDE.md` ("Scanner"). Why it was built this way: `docs/superpowers/specs/2026-12-21-ticket-scanning-design.md`.

Status on 2026-12-23: built, reviewed and covered by automated tests. Tested successfully on a real iPhone over HTTPS with the real backend (dev mode) and a local test Keycloak. Not yet tested on Android or with the school's Keycloak on a phone. The camera stop on hiding the page was changed after the iPhone test.

## Before the ball

- [ ] **Persistent database.** Outside dev mode the backend keeps everything in memory: a restart deletes all orders, tickets and check-ins, and every guest then shows as "Ungültiges Ticket".
- [ ] **Repeat lock/unlock and app switching on the iPhone**: the camera is now turned off while the page is hidden.
- [ ] **Test on a real Android phone** (iPhone done on 2026-12-23) over HTTPS (tunnel): permission prompt, rear camera, focus, reading speed, locking and unlocking the phone and switching apps. Use test orders only: a check-in cannot be undone.
- [ ] **Fill `SCANNER_USERS` early.** A change needs a backend restart until issue #42 is done.

## Rules for helpers

- Log in first, then open "Scanner" from the menu.
- Show the camera one code at a time.
- Tap "Nächster Scan" only when the next guest's code is up. Otherwise the same ticket is sent again and shows "Bereits eingelassen".
- "Bereits eingelassen" with a time only seconds ago is probably the same guest: the first answer got lost or the ticket was scanned twice. Compare name and time.

## Known limits

Scanner:

- If only one of two visible codes is readable, that one is checked in. The result shows name and ticket number.
- Locking the phone again while the camera restarts can leave the picture frozen. Lock and unlock again, or reload.
- No message if the decoder fails on every frame; no loading message or time limit while it loads (about 1 MB, then cached).
- Reloading on a bad network, or opening `#scanner` logged out, leads to the start page.
- The screen is not kept awake.
- No manual entry of ticket numbers for unreadable codes (wanted later).
- `zxing_reader.wasm` is copied from `zxing-wasm`, a dependency of `barcode-detector`. Check the path when upgrading.

Login:

- While Keycloak is unreachable, HTL users with an expired login may order as guests or be asked to log in again.
- A cancelled login with an old token that has no refresh token can leave the login state unclear until logout. Very unlikely.
- Other pages (e.g. the admin panel after a long sleep) still log out when they send an expired token.

Code and tests:

- `ConcurrencyTest.parallelScansOfOneTicketCheckInExactlyOnce` expects ten 200 answers, so a 503 `TRY_AGAIN` fails it.
- `ScannerTest` does not check `checkedInAt` for a ticket scanned before its order was cancelled; the guest test for `isScanner` in `auth.service.spec.ts` also passes without the guest condition.
- `isAdmin` and `isScanner` in `auth.service.ts` repeat the same conditions; `polish.css` hard-codes the green `#2b632c`.

## Adding helpers without a restart (issue #42)

Proposed, not approved yet: a scanner list in the database, managed in the admin panel, with `SCANNER_USERS` as fixed base list. Rejected alternatives:

- **Re-reading a file at runtime:** someone would need server access on the night.
- **A Keycloak role:** the school's IT would have to assign it, and the app deliberately ignores roles in the token.
