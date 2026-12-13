# Stagepass

Stagepass uses React, TanStack Query, NestJS and PostgreSQL. The API exposes GET /health/live and GET /health/ready.

[Architecture](docs/architecture.md) · [Release runbook](docs/deployment.md) · [Test report](reports/test-report.md) · [Conversation](prompts/stagepass.json) · [Follow-up](prompts/stagepass-followup.json)

![Event discovery with four sample shows](docs/screenshots/discover.png)

[Admin Studio](docs/screenshots/admin.png) · [Reserve a pass](docs/screenshots/reserve.png) · [Mobile wallet](docs/screenshots/wallet.png) · [Cancelled pass](docs/screenshots/cancelled.png)

The screenshots use temporary test records. To reproduce them, use an empty migrated local test database, build both apps and set CAPTURE=1 for the browser test. Leave CAPTURE unset for ordinary test runs.

## Local setup

Use Node 24.9+ and Docker Compose. In PowerShell run

```powershell
npm.cmd ci
docker compose up -d --wait db
$env:DATABASE_URL = "postgresql://stagepass:localonly@127.0.0.1:5434/stagepass"
npm.cmd run build
npm.cmd run db
npm.cmd test
$env:JWT_SECRET = node -p "require('crypto').randomBytes(32).toString('hex')"
$env:APP_ORIGIN = "http://localhost:5173"
npm.cmd run api
```

In a second terminal run `npm.cmd run dev` and open http://localhost:5173. Vite proxies /api/ to port 3000. Use localhost so the browser origin matches APP_ORIGIN. Run the build again after editing backend sources. The database integration tests skip when DATABASE_URL is unset.

Register to browse events. A fresh database has no shows. Provision an administrator as described below and publish one in Admin Studio. Prices are displayed in dollars. Discovery, the wallet and Admin Studio request 12 rows per page. Discovery keeps filter settings in the URL.

After building and migrating, run `npm.cmd run e2e -w frontend` with DATABASE_URL set to a local test database and Chrome installed. The test starts temporary servers, uses port 5189, creates temporary accounts and shows, and removes those test records. The browser suite uses axe-core to check WCAG 2.0 and 2.1 A and AA rules on sign-in, admin, catalog, reservation and wallet screens. It checks both catalog themes. Set TEST_DEV=1 to exercise Vite development mode.

## API reference

GET /api/openapi.json serves the Swagger-generated OpenAPI document. Import it into an OpenAPI viewer to inspect endpoints, authorization, JSON inputs, query parameters and error responses. Run the API directly or use the Vite proxy.

## Authentication API

API errors use a nested object such as `{"error":{"code":"INSUFFICIENT_SEATS","message":"Insufficient seats","requestId":"..."}}`. The ID matches X-Request-Id. For a price mismatch, read error.code and error.unitPriceMinor. Authentication refreshes for a signed-in user include X-Stagepass-User to prevent retrying a request under another account.

The sample secret is temporary. Replacing it invalidates access tokens. Keep a stable secret outside source control for persistent deployments.

- POST /api/auth/register accepts name, email and password (12–256 characters). Registration always creates a USER.
- POST /api/auth/login accepts email and password. Login, refresh and logout require an Origin matching APP_ORIGIN and the header X-Stagepass set to 1. Use HTTPS or localhost with a same-origin proxy for browser cookies.
- Keep the returned accessToken in memory. Send it as a Bearer token to GET /api/auth/me or the administrator check GET /api/auth/admin.
- POST /api/auth/refresh rotates the seven-day HttpOnly cookie and returns a ten-minute JWT. POST /api/auth/logout revokes the session. Both use the cookie. Protected requests check the session and current role in PostgreSQL.

To provision a new administrator, supply ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD and DATABASE_URL through the process environment and run `node apps/backend/dist/admin.js` after building. Existing accounts cannot be promoted by this command. Clear the password variable afterward.

## Events API

All routes require a Bearer token. Only admins can manage events. Admin Studio also reads GET /api/bookings/summary for confirmed booking counts and gross totals across all accounts.

POST /api/events creates an event and its inventory together. Use a unique code, a future ISO timestamp with timezone and an integer price in minor currency units.

```json
{
  "eventCode": "STG-JAZZ-01",
  "name": "Jazz Night",
  "venue": "Main Hall",
  "category": "concert",
  "startsAt": "2030-06-12T19:00:00+05:30",
  "ticketPriceMinor": 49950,
  "totalSeats": 100,
  "featured": false
}
```

- GET /api/events and GET /api/events/search accept q (name, venue or code), category, from (inclusive), to (exclusive), minPriceMinor and maxPriceMinor. Use upcoming=true to restrict results to upcoming events. GET /api/events/bounds returns the catalog maximum price.
- Results contain items and nextCursor. Sort ascending with sort=date (default) or sort=price. Set limit from 1 to 100 (default 20). Repeat the same filters and sort with cursor set to nextCursor until it is null.
- GET /api/events/:id returns event details including availableSeats and totalSeats.
- PUT /api/events/:id requires the current integer version from the event response and one or more metadata fields. A concurrent edit returns 409. Reload the event before editing again. The code and seat counts cannot be edited.
- POST /api/events/:id/add-seats accepts `{"seats": 10}` and increments both seat counts before the start time.
- DELETE /api/events/:id archives the event and returns 204. Its code stays reserved.

## Booking tickets

Send POST /api/events/:id/book with a Bearer token, an Idempotency-Key header (a fresh UUID per intended purchase) and a JSON body such as `{"ticketCount": 2, "expectedUnitPriceMinor": 49950}`. The required price must match the displayed event's ticketPriceMinor. Use the same key and body when retrying an uncertain result. A 409 PRICE_CHANGED response includes the new unitPriceMinor. Display the updated total and obtain confirmation before resubmitting.

Successful requests return 201 with the confirmed booking and original price. totalPriceMinor is a decimal string so large integer totals remain exact in JavaScript. Repeating the request returns the original receipt. Reusing a successful key for a different event or quantity returns 409. Keys are scoped to the authenticated account.

Archived or missing events return 404. Started events and insufficient inventory return 409. Failed transactions release the key and roll back any seat changes.

The browser keeps an unresolved booking's key, event and request body in session storage for the current tab and user. After a lost response, **Retry original booking** can recover a committed receipt or finish the original request. Closing the tab may clear that record. Review My Bookings before starting another purchase.

## Personal history and cancellation

Both endpoints require a Bearer token.

- GET /api/bookings/me returns the signed-in user's confirmed and cancelled bookings, newest first. Pass status=CONFIRMED or status=CANCELLED to filter before pagination. The total field counts all your bookings. Each item includes the original prices and current event details, including archived events. Pass limit (1–100, default 20) and use nextCursor as cursor to continue until nextCursor is null.
- POST /api/bookings/:id/cancel takes the booking ID and no body. The owner can cancel before the event starts, including when it has been archived. Success returns 200 with id, status and cancelledAt. Retries return the same receipt without restoring seats again.
- A missing booking or one belonging to someone else returns 404. A first cancellation after the start time returns 409.

## Operations

The API requires DATABASE_URL, JWT_SECRET (at least 32 characters) and APP_ORIGIN at startup. Use an exact HTTPS origin in production. TLS termination and frontend framing headers belong at the deployment proxy. Leave TRUSTED_PROXY unset for direct connections. Behind a reverse proxy, specify only the trusted proxy IP or CIDR and configure it to overwrite forwarded client addresses.

Each API process limits requests per client IP over one minute. Authentication POSTs allow 30, other writes 180 and reads 600. Health checks are exempt. Requests over the limit receive 429. The request body limit is 32 KiB. Configure a shared edge limiter before scaling horizontally.

GET /health/live checks the process. GET /health/ready queries the bookings table. For GET /metrics set a separate random METRICS_TOKEN of at least 32 characters and send it as a Bearer token. Keep the endpoint private. It exposes Prometheus text counters, latency buckets, cache hits and misses, and resident memory. Request logs are JSON with a request ID, route template, method, duration, status and available actor or resource IDs. Match the response X-Request-Id to the log entry.

Catalog responses are shared across authenticated readers for up to two seconds in a 128-entry process-local cache. Successful writes clear the local cache. Other instances may still show stale quantities until expiry. Booking and cancellation always use PostgreSQL. Wallet and session data bypass this cache.

### Verification

Run `npm.cmd run lint`, `npm.cmd run format:check` and `npm.cmd run test:ui` to verify source quality and filter behavior. After the local build and migration, run `npm.cmd test`, `npm.cmd run test:load` and `npm.cmd audit --omit=dev`. The load check starts an ephemeral loopback HTTP server with one temporary account, issues 100 parallel identical searches, competes for 10 seats with 100 independent requests, then retries one cancellation 20 times. It checks database counts, prints timing percentiles and removes the test records. These short local bursts do not establish production capacity.

CI checks advisories at high severity or above. The workspace overrides two Prisma configuration dependencies, deepmerge-ts and effect. Revisit these pins on the next Prisma upgrade and verify client generation and migrations.

## My AI Usage

Codex enabled strict TypeScript, added automated accessibility checks, extracted event and session persistence, modularized the UI, added cursor pagination, extracted the booking transaction boundary, documented HTTP inputs through OpenAPI, and implemented event version checks and local CI checks.

The [plan audit](reports/plan-audit.md) separates original findings from verified fixes. Codex wrote regression tests and implemented price reconfirmation, showtime checks, browser retry recovery, structured errors and dialog keyboard navigation. The conversation export covers user and assistant messages available at export time.

Codex used the supplied implementation plan and UI reference to scaffold the workspaces, API health checks, Prisma migration, React preview, tests and CI workflow.
Codex also implemented backend authentication, session rotation, role checks, administrator provisioning and integration tests.
Codex added event management, search, cursor pagination and inventory updates with PostgreSQL integration tests.
Codex implemented transactional bookings, retry protection and tests for concurrency and rollback.
Codex added personal booking history and transactional cancellation with ownership, timing and concurrency tests.
Codex connected the React interface to the API and added a Playwright test spanning desktop and mobile layouts.
Codex added HTTP protections, telemetry, catalog caching, session lookup optimization and a local load check.
