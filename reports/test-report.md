# Stagepass verification · 13 December 2026

The local release checks passed. The tests used Node 26.14.0 on Windows, PostgreSQL 16 in Docker and headless Chrome. The release containers use Node 24 and Caddy 2.

| Command | Observed result |
| --- | --- |
| npm run build | Prisma generation, TypeScript compilation and Vite production bundling passed |
| npm test | 24 of 24 tests passed across 5 suites in 8.617 seconds |
| npm run e2e -w frontend with CAPTURE=1 | 1 of 1 passed in 32.1 seconds, excluding runner startup |
| node deploy/check.cjs | Fresh database migrations, frontend 200, unauthenticated events 401, private metrics 404 and internal readiness 200 |
| npm audit --omit=dev | Zero reported production vulnerabilities |
| Full npm audit | 18 moderate findings in development dependencies, zero high or critical |

## HTTP bursts

The final local run of npm run test:load used one account, a single API process and an ephemeral test event. Percentiles include the HTTP response body and are in milliseconds.

| Workload | Requests | Outcome | p50 | p95 | p99 |
| --- | ---: | --- | ---: | ---: | ---: |
| Identical search | 100 | 100 successful | 125 | 136 | 138 |
| Independent attempts for 10 seats | 100 | 10 confirmed, 90 conflicts | 254 | 310 | 313 |
| Cancel the same pass | 20 | 20 successful responses, one seat restored | 47 | 64 | 65 |

The database ended the booking burst with ten bookings and zero seats left. Repeating cancellation restored exactly one seat. Separate integration tests exercised retry keys, transaction rollback, ownership, session rotation, cache invalidation and access restrictions.

## Browser and release evidence

The browser test published a show, edited its venue, added capacity, registered a buyer, searched, booked, reloaded the session, cancelled and archived the event. It used desktop and 390 × 844 mobile layouts. See the [screenshots](../docs/screenshots/). The initial unauthenticated session refresh returned the expected 401.

The first release check caught a 200 response containing the frontend shell for /metrics. After correcting Caddy routing, the isolated release check passed and removed the test stack.

## Scope

These are short local checks. Sustained throughput, internet-facing TLS, remote CI, backup recovery and production capacity remain unverified. Jest emitted an experimental VM modules warning. Vite ignored React Query's module-level use client directives during the client build.
