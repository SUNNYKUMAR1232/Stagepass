# Stagepass plan audit · 13 December 2026

## Follow-up status

The findings below record the original audit at 03baaa6. Use this update for the current status.

| Finding | Follow-up |
| --- | --- |
| 1 · Development history | Preserved the original commits. New failing tests, fixes and a shared showtime refactor are recorded separately, beginning at 98e3bec. The original assessment history gap remains. |
| 2–3 · Price and cutoff | Fixed in 9db9d6c and 1d5d0bf. Booking now requires the displayed unit price. The database clock is checked after inventory lock waits. |
| 4 · Browser retries | Fixed the two tested scenarios in 366d3b6. Recovery is scoped to one tab and account. The user must explicitly retry an uncertain result. |
| 5 · Deployment limits | Configured trusted proxy handling and tested independent quotas for two simulated addresses. Verify both hops in staging. |
| 6 · Contracts and accessibility | Added structured errors, OpenAPI at /api/openapi.json, and version checks for concurrent event edits. The browser tests cover dialog naming and keyboard focus. Axe checks cover sign-in, admin, both catalog themes, reservation and wallet states. Manual screen reader review remains open. |
| P0 evidence | Added booking insertion failure and search boundary tests. See the [current test report](test-report.md). |
| Frontend | Split the app into TypeScript feature modules. Search and pagination run on the server. The production build now enforces TypeScript strict mode. |
| Backend | Booking rules and use cases are independent of Nest and Prisma. SessionStore and EventRepository isolate Prisma access from the controllers. They still depend on Nest exceptions. |
| CI and deployment | Local lint, formatting, tests and fresh Docker deployment checks passed. The local backup restore preserved inventory and its capacity constraint. Hosted CI, Trivy scans, staging backup recovery and production capacity remain unverified. |

## Original review

Reviewed the 23 sections of the supplied plan and the 36 roadmap items against revision 03baaa6. The original assessment PDF was absent. The assessment requirements below are those quoted in the plan. The earlier blanket completion claim overstated the evidence.

## Findings in priority order

### 1. The required development history is missing

Sections 17 and 20 explicitly call for visible Red–Green–Refactor history. The repository has two commits, e36fd92 for the application and tests together and 03baaa6 for packaging and evidence. Both have the required AI trailer. The transcript records earlier failing tests, but reviewers cannot inspect separate test-first commits. Preserve existing history. Record real failing tests, fixes and refactors separately for future changes. The original history cannot be recreated honestly.

### 2. The buyer can confirm a different price from the one displayed

**Reproduced with the API.** Create a show at 1,000 minor units, read it, change the price to 2,000 and submit the UI's normal ticketCount-only request. The server returned 201 with unitPriceMinor 2,000. No payment was taken. The database correctly preserves the price at booking time, as required by §8. The missing protection is buyer reconfirmation.

[App.jsx](../apps/frontend/App.jsx#L277) sends only quantity. [BookingService](../apps/backend/src/bookings.ts#L100) reads the current price under lock. Send the displayed price or version, compare after acquiring the lock, and return 409 with refreshed details when it differs. Test that a mismatch consumes no seats and a successful retry still replays the original receipt.

### 3. Seat additions can cross the event start boundary

**Reproduced with PostgreSQL.** Created a four-seat event and held its inventory row lock. Started an add-two request with 1.2 seconds left, then released the lock after 1.7 seconds. The API returned 200 with six total seats 527 ms after the scheduled start. [EventsController.add](../apps/backend/src/events.ts#L139) uses transaction-start CURRENT_TIMESTAMP before the inventory wait. Check clock_timestamp() after acquiring the lock, or after the update inside the transaction and roll back on conflict. Assert 409 and unchanged capacity under contention.

### 4. Retry and session identity need browser tests

**Code review only.** [api.js](../apps/frontend/api.js#L27) automatically retries requests after refresh. A different account can sign in in another tab and replace the shared refresh cookie. The original tab does not verify the refreshed identity before resending a write. Test the two-tab account switch and stop the write if the identity changes. [App.jsx](../apps/frontend/App.jsx#L228) keeps retry keys in memory. A reload after a lost confirmation can generate a fresh key for the same intent. Add a recovery flow for uncertain outcomes.

### 5. The release proxy shares rate limits by default

[Release Compose](../compose.release.yaml) leaves TRUSTED_PROXY empty and [Caddy](../deploy/Caddyfile) forwards all requests from the web container. The API buckets by request IP, so users behind this proxy share a quota, including 30 authentication POSTs per minute. Configure trusted proxy boundaries and test two distinct clients before public traffic. Never trust arbitrary forwarding headers.

### 6. Contract and accessibility gaps

- Observed 409 body `{"message":"Insufficient seats","error":"Conflict","statusCode":409}`. Section 7 specifies a nested error with stable code, message and requestId. The ID currently appears in a response header. Update API and UI error parsing together. No OpenAPI document was found.
- [Dialog](../apps/frontend/App.jsx#L721) handles Escape but lacks an accessible name, focus containment and focus restoration. Separate form labels lack htmlFor associations. The browser test uses placeholders and does not establish WCAG 2.2 AA compliance.
- [Admin edits](../apps/backend/src/events.ts#L119) have no expected version check. Concurrent edits can overwrite each other. Optimistic locking is recommended in §8.

## Roadmap reconciliation

| Phase | Roadmap items | Assessment |
| --- | --- | --- |
| 1 · Foundation | Monorepo, TypeScript/Nest, PostgreSQL/Prisma, Jest, GitHub Actions | Backend and integration foundation verified. Workflow exists. No Git remote or hosted CI run available. |
| 2 · Authentication | Registration, login/hash, JWT, roles/admin provisioning | Implemented. Positive and rejection tests pass. Argon2id benchmarking and multi-tab session handling remain unverified. |
| 3 · Events | Rules, admin CRUD, search, pagination/indexes | Implemented with archival. Seat cutoff defect above. Search tests cover venue, category, maximum price and cursors, but omit explicit date boundary, minimum price and code tests. |
| 4 · Booking | Quantity, atomic allocation, transaction, idempotency, concurrency | All five mechanisms exercised locally. Failure injection targets receipt persistence after insert. The exact booking-insert failure case in §17 lacks a dedicated test. |
| 5 · Cancellation | Ownership, atomic transition, restoration, double cancellation | All four exercised, including concurrent retries and resale. |
| 6 · UI | Design/layout, auth, discovery, booking/cancellation, admin | Main flow passes on desktop and mobile sizes. Accessibility, architecture and large-catalog handling are incomplete. |
| 7 · Hardening | Limits/headers, logs/health, caching/DB, load/security | Local controls present. Production capacity, failover, backup restoration, proxy isolation and broad security testing remain unverified. |
| 8 · Delivery | Docker, report, screenshots, AI history, README/architecture | Local artifacts present, including five screenshots and the earlier transcript. Export predates this audit. No hosted deployment or original assessment PDF was available. |

## Architecture and operations

- **Sections 2–5 and 10.** NestJS, Fastify, Prisma and PostgreSQL match the plan. One AppModule wires all controllers. BookingService uses Prisma and Nest exceptions directly. Event and auth persistence live in controllers. The independent domain layer and repository ports described in the plan are absent.
- **Sections 6–9.** Core tables, indexes, integrity checks, price snapshots, ownership and transaction boundaries are present. Prisma detected no schema difference against the local database. This comparison does not prove every raw SQL constraint. Administrative audit records are request logs rather than a dedicated audit table.
- **Sections 11–14 and 18.** Short local caching, invalidation, coalescing, session checks, JSON access logs, health probes and private metrics are present. Metrics cover HTTP counts, latency, cache and memory. Missing evidence includes trace collection, pool saturation, lock waits, duplicate rates, sustained workload, timeout handling and automated backup recovery. The previous audit reported zero production and 18 moderate development findings. Dependency advisories were not rescanned in this review.
- **Sections 15–16.** React, Tailwind, TanStack Query and Playwright are present. The UI remains one large JSX file plus a JS client. It uses local navigation and form state instead of TypeScript feature folders, URL filters, React Router and React Hook Form. [collect](../apps/frontend/api.js#L65) fetches every page of events and history, including on periodic refresh. The server already supports filtering and cursors. Use bounded on-demand pages and server-side search.
- **Sections 17–20.** CI runs builds, audit, Jest, local load checks, browser and Docker checks. No lint/format gates, dedicated secret or image scan, staging rollout or post-deploy rollback verification. Frontend component tests and measured frontend coverage are missing. Fastify injection, Compose and a Node HTTP harness substitute for Supertest, Testcontainers and k6.
- **Sections 22–23.** Redis, queues, Kubernetes and separate microservices are conditional or deferred. Their absence is not an initial release blocker. Payment, refunds, numbered seats and temporary holds were explicitly excluded. The illustrative rupee prices and blue theme differ from the supplied UI reference, which uses dollars and violet.

## Fresh verification

| Check | Observed |
| --- | --- |
| Build | Backend and frontend passed |
| Jest with PostgreSQL | 24 of 24 passed across five suites |
| Jest coverage of compiled dist/*.js | 90.52% lines, 69.10% branches, 95.74% functions, 87.80% statements |
| Chrome | One combined desktop/mobile flow passed in 13.7 seconds |
| Prisma schema diff | No difference detected |
| Docker release smoke test | Passed on isolated Compose stack. Homepage 200, protected events 401, metrics 404, internal readiness 200. Test stack removed. |
| Search burst | 100 successes, p95 152 ms |
| Booking burst | 10 successes and 90 conflicts for 10 seats, p95 370 ms |
| Cancellation burst | 20 successful responses for one cancellation, one restored seat, p95 66 ms |

The 85% overall line target is exceeded on compiled JavaScript. This is not source-mapped TypeScript coverage or proof of the separate domain, use-case, API and frontend targets. The bursts used one account and one local API process. They do not demonstrate a 10,000-attempt flash sale, 100,000 concurrent users, sustained throughput or 99.95% availability.

## Recommended sequence

1. Preserve the two existing commits and start genuine test-first history for the price and cutoff regressions. Obtain the original PDF before claiming assessment compliance.
2. Add multi-tab identity and interrupted-booking tests, then fix retry handling and the error contract.
3. Correct keyboard and label behavior, add browser accessibility checks and paginate server-side.
4. Validate real proxy isolation, backup restoration and staging load before public release. Refresh the transcript and test report at submission time.
