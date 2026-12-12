# Maturaball Ticketing (Quarkus + Angular)

## Run

Terminal 1 (backend, http://localhost:8080):

    cd backend
    mvn quarkus:dev          # or: quarkus dev

Terminal 2 (frontend, http://localhost:4200):

    cd frontend
    npm install
    npm start

## Verify

    curl http://localhost:8080/api/inventory               # prices, capacities, held seats
    curl http://localhost:8080/api/admin/orders            # 18 sample bookings (DEMO-001 … DEMO-018)

    curl -i -X OPTIONS http://localhost:8080/api/orders \
      -H "Origin: http://localhost:4200" \
      -H "Access-Control-Request-Method: POST"
    # expect: Access-Control-Allow-Origin: http://localhost:4200

Bookings live in memory and reset when Quarkus restarts (or via `POST /api/demo/reset`).
