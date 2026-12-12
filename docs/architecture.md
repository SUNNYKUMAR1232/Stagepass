# Stagepass architecture

Stagepass is a modular monolith. The API and browser UI ship independently and PostgreSQL owns accounts, inventory, sessions and receipts.

```mermaid
flowchart LR
  Browser -->|HTTPS| Edge[Existing TLS proxy]
  Edge -->|loopback 8180| Web[Caddy and React bundle]
  Web -->|/api/| API[NestJS and Fastify]
  API -->|Prisma and parameterized SQL| DB[(PostgreSQL 16)]
  Migrate[Release migration job] --> DB
  Monitor[Private collector] -->|Bearer token| API
```

## Data boundaries

| Relationship | Invariant |
| --- | --- |
| User to sessions | Refresh cookies rotate. Only the digest is stored. Logout removes the session. |
| Event to inventory | One inventory row per event. Available seats stay between zero and total capacity. |
| User and event to bookings | Each receipt stores the original unit price and total in minor units. |
| User to booking keys | The composite primary key serializes retries for one user and key. |

The browser keeps the access token in memory. Each protected API request verifies the JWT and reads the current session and role. Public registration cannot select an administrator role. The admin CLI creates new accounts only.

## Reserving the last seat

1. Claim the user and idempotency key in a read-committed transaction. An identical retry returns the saved confirmation. Different input returns 409.
2. Take a shared lock on the event to prevent concurrent edits or archival. Atomically decrement inventory only if enough seats remain.
3. Check the database clock after the inventory lock wait. If the show has started or allocation failed, roll back.
4. Insert the booking and save its response before committing. A failed receipt write rolls back the allocation and key too.

A cancellation locks the event and the owner's booking. Repeated requests return the first cancellation timestamp. The first successful cancellation restores seats and changes status together. The original booking receipt remains immutable. Current booking status comes from the personal history endpoint.

## Reads and limits

Event lists use keyset pagination with UUID tie breakers. The UI fetches all pages and filters locally. Catalog reads can share a two-second cache. Writes clear the serving process's cache. Transactions always check the database. History includes archived shows and uses current venue and schedule alongside the booked price.

Rate limits, metrics and caches are local to one process. For a larger catalog, move filtering to the existing search endpoint and paginate in the browser. For multiple replicas, coordinate admission at the edge. Measure connection usage and lock waits under representative traffic before increasing capacity.

The current scope covers general admission. Payments, refunds, numbered seats, email delivery, temporary holds and disaster recovery automation are outside this release.
