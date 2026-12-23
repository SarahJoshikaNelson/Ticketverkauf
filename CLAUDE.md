# CLAUDE.md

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
```

Frontend (http://localhost:4200):

```sh
cd frontend
npx ng test --watch=false --include src/app/core/booking.store.spec.ts  # single spec file
npx prettier --write src   # formatting: printWidth 100, single quotes
```

The Angular CLI rejects the default `node` on this machine (v24.8.0, too old): prefix `ng`/`npm` commands with `PATH=/opt/homebrew/opt/node@26/bin:$PATH`.

Prototype (http://127.0.0.1:4173, no install needed):

```sh
cd Prototype/maturaball
node --test tests/booking.test.mjs       # booking/finance logic tests
node --test --test-name-pattern="Gastbuchung" tests/booking.test.mjs  # single test
```

## Project skill vs. current code

`.claude/skills/ticketing-dev/SKILL.md` (`ticketing-fullstack`) describes the **target** architecture and the domain rules to follow when building real features (server-side seat locking, hold expiry, idempotent payment confirmation, money never as `double`/`float`, entities mapped to record DTOs, 409 on seat conflicts). Its layout and commands don't match the repo yet. Go by the code wherever they differ:

- There's no `./mvnw`; use `mvn`.
- The backend package is `org.acme.ball`, not `com.yourorg.ticketing`.
- Panache is set up on H2: in memory (rebuilt from `import.sql` on every start) for tests and prod; dev mode keeps a file database under `backend/data/` (see Data). Postgres, Redis, Testcontainers, Swagger and Tailwind aren't set up.
- Hold expiry covers seats only: an unconfirmed seated order holds its seats for `ball.reservation.timeout-minutes`. Unconfirmed standing orders hold their tickets until they are cancelled, as in the prototype.
- The frontend uses `core/`, `layout/` and `pages/` under `src/app/`, not `features/` or `shared/`.

## Architecture notes

- **Backend ↔ frontend wiring:** the frontend calls the relative `/api` (the `API_BASE_URL` token in `frontend/src/app/core/api.service.ts`). `npm start` runs `ng serve --proxy-config proxy.conf.json`, which forwards `/api` to `http://127.0.0.1:8080` (not `localhost`: on this machine an Apache `httpd` listens on IPv6 `:8080`) and rewrites the `Origin` header to `http://localhost:4200`, so requests arriving through a public tunnel pass Quarkus CORS (which answers 403 to unknown origins). `angular.json` sets the dev server's `allowedHosts: true` so tunnel host names are accepted (`--allowed-hosts all` would not work: Vite treats `all` as a literal host). Quarkus CORS in `backend/src/main/resources/application.properties` (origin `${BALL_PUBLIC_URL}`, methods `GET,POST,OPTIONS`, headers incl. `authorization` and `idempotency-key`) only matters for direct cross-origin calls. All endpoints use POST for state changes. Links in e-mails use `BALL_PUBLIC_URL`; set it to the tunnel URL when testing on a phone.
- **Details per part:** read `backend/CLAUDE.md`, `frontend/CLAUDE.md` or `Prototype/maturaball/CLAUDE.md` before working on that part (both backend and frontend for a feature that spans them).

# The `prototype/` folder is the source of truth for UI and styling. When migrating or building features in `frontend/`, replicate the exact layout, CSS, and visual appearance from `prototype/` without altering the design.

# Never read, grep, or inspect any files inside the Old/ directory unless I explicitly ask you to.