# Prototype notes

- **Prototype tests:** `tests/booking.test.mjs` loads `dist/app.js` into a `node:vm` context with stubbed DOM/storage and calls its top-level functions (`placeOrder`, `verifyOrder`, `adminStats`, …) by name. Renaming or restructuring those globals in `app.js` breaks the tests. The same checks are ported to `backend/src/test/.../BallResourceTest.java` and `frontend/src/app/core/*.spec.ts`.
