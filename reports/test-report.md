# Stagepass verification · 13 December 2026

The local release checks passed. The tests used Node 26.14.0 on Windows, PostgreSQL 16 in Docker and headless Chrome. The release containers use Node 24 and Caddy 2.

| Command | Observed result |
| --- | --- |
| npm run build | Prisma generation, TypeScript compilation and Vite production bundling passed |
| Jest with PostgreSQL and coverage | 39 of 39 tests passed across 6 suites in 10.714 seconds |
| Chrome via Playwright | 4 of 4 passed in 47.8 seconds with axe-core checks and refreshed screenshots |
| node deploy/check.cjs | Fresh database migrations, OpenAPI and frontend 200, unauthenticated events 401, private metrics 404 and internal readiness 200. A fresh pg_restore recovered the test event and 25 seats and enforced the capacity constraint |
| npm audit --omit=dev | Zero reported production vulnerabilities |
| Full npm audit | 18 moderate findings in development dependencies, zero high or critical |

Coverage of compiled backend dist/**/*.js was 92.43% lines, 71.31% branches, 95.07% functions and 89.62% statements. These figures do not measure original TypeScript or frontend coverage. The booking domain and application use cases each reached 100% compiled line coverage. The npm audit was repeated after installing tooling.

Regression coverage includes expired event starts during inventory contention, stale prices, booking insert failures, receipt persistence failures, search boundaries and refresh identity checks.

Strict frontend compilation, ESLint and Prettier passed. Both Vitest filter tests passed. The local quota test used two forwarded addresses. Host proxy behavior requires staging verification.

## HTTP bursts

The final local run of npm run test:load used one account, a single API process and an ephemeral test event. Percentiles include the HTTP response body and are in milliseconds.

| Workload | Requests | Outcome | p50 | p95 | p99 |
| --- | ---: | --- | ---: | ---: | ---: |
| Identical search | 100 | 100 successful | 156 | 160 | 163 |
| Independent attempts for 10 seats | 100 | 10 confirmed, 90 conflicts | 314 | 375 | 376 |
| Cancel the same pass | 20 | 20 successful responses, one seat restored | 47 | 69 | 70 |

The database ended the booking burst with ten bookings and zero seats left. Repeating cancellation restored exactly one seat. Separate integration tests exercised retry keys, transaction rollback, ownership, session rotation, cache invalidation and access restrictions.

## Browser and release evidence

Chrome verified recovery of a lost confirmation after reload with one booking, rejection of a retry after another tab changed accounts, and explicit confirmation of an updated price after a 409. The sign-in dialog test covered accessible naming, reverse keyboard navigation, Escape and focus restoration. The fourth scenario checked server filtering and pagination across 13 shows and reload behavior. Axe checked WCAG 2.0 and 2.1 A and AA rules on sign-in, admin, both catalog themes, reservation, wallet and cancelled ticket screens. The checks caught low contrast and unnamed or mismatched controls. These automated checks cover selected states only.

The browser test published a show, edited its venue, added capacity, registered a buyer, searched, booked, reloaded the session, cancelled and archived the event. It used desktop and 390 × 844 mobile layouts. See the [screenshots](../docs/screenshots/). The initial unauthenticated session refresh returned the expected 401.

The first release check caught a 200 response containing the frontend shell for /metrics. After correcting Caddy routing, the isolated release check passed and removed the test stack.

## Scope

These are short local checks. Sustained throughput, internet-facing TLS, hosted CI and Trivy scans, staging backup recovery and production capacity remain unverified. Jest emitted an experimental VM modules warning. Vite ignored React Query's module-level use client directives during the client build.
