# Ticket Starter (Quarkus + Angular)

## Run

Terminal 1 (backend, http://localhost:8080):

    cd ticket-backend
    mvn quarkus:dev          # or: quarkus dev

Terminal 2 (frontend, http://localhost:4200):

    cd ticket-frontend
    npm install
    npm start

## Verify

    curl http://localhost:8080/api/tickets                 # {"count":0}
    curl -X POST http://localhost:8080/api/tickets/book    # {"count":1}

    curl -i -X OPTIONS http://localhost:8080/api/tickets/book \
      -H "Origin: http://localhost:4200" \
      -H "Access-Control-Request-Method: POST"
    # expect: Access-Control-Allow-Origin: http://localhost:4200

The count lives in memory and resets when Quarkus restarts.
