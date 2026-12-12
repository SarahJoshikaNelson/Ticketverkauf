---
name: ticketing-fullstack
description: Full-stack development conventions, architecture, and domain rules for the Angular and Java Quarkus ticketing platform. Use when building, debugging, or refactoring features related to events, seat selection, reservations, checkout, orders, or API endpoints.
---

# Ticketing Platform Development Guide

## Architecture & Directory Layout
- **Frontend (`/frontend`):** Angular [v18+], standalone components, Signals for local state, TailwindCSS.
  - `src/app/features/` — Domain modules (`events/`, `seat-map/`, `checkout/`, `orders/`).
  - `src/app/core/` — Auth interceptors, global error handlers, API base config.
  - `src/app/shared/` — Reusable UI components and TypeScript DTO interfaces.
- **Backend (`/backend`):** Java [21], Quarkus [3.x], Hibernate ORM with Panache, PostgreSQL, Redis.
  - `src/main/java/com/yourorg/ticketing/resource/` — JAX-RS (`@Path`) REST endpoints.
  - `src/main/java/com/yourorg/ticketing/service/` — Business logic & `@Transactional` boundaries.
  - `src/main/java/com/yourorg/ticketing/domain/` — Panache entities & repositories.
  - `src/main/java/com/yourorg/ticketing/dto/` — Java `record` request/response DTOs.

## Development & Test Commands
- **Start Backend (Dev Mode):** `cd backend && ./mvnw quarkus:dev` (Swagger UI at `/q/swagger-ui`)
- **Run Backend Tests:** `cd backend && ./mvnw test` (Uses Testcontainers for Postgres/Redis)
- **Start Frontend:** `cd frontend && npm start` (Proxies `/api` to `localhost:8080`)
- **Run Frontend Tests:** `cd frontend && npm test`

## Ticketing Domain Rules (Strictly Enforce)
1. **Seat Locking & Concurrency:** Never trust client-side seat availability. Seat reservation endpoints must acquire a lock (e.g., Redis distributed lock or DB `LockModeType.PESSIMISTIC_WRITE`) before transitioning a seat from `AVAILABLE` to `HELD`.
2. **Hold Expiration:** Held seats expire after `[10 minutes]`. Any checkout request must verify `holdExpiresAt > Instant.now()` inside the transaction.
3. **Idempotency:** Payment confirmation and ticket issuance endpoints must accept an `Idempotency-Key` header to prevent duplicate ticket generation on network retries.
4. **Money Representation:** Store and transfer all monetary amounts in minor units (`Long` cents/paise) or `BigDecimal`—never `double` or `float`.

## Coding Conventions
### Backend (Quarkus)
- Never expose JPA/Panache entities directly in REST responses; always map to Java `record` DTOs.
- Keep JAX-RS resources thin: validate input with `@Valid`, delegate immediately to a `@ApplicationScoped` service.
- Return RFC 7807 Problem Details (or standard `{ "code": "...", "message": "..." }`) on `409 Conflict` (e.g., seat already taken).

### Frontend (Angular)
- Use `inject()` instead of constructor injection.
- Use Angular Signals (`signal`, `computed`) for synchronous UI state (like selected seats and cart totals) and RxJS only for HTTP streams and WebSocket/SSE live seat updates.
- Always handle `409 Conflict` on seat selection by refreshing the seat map and notifying the user.