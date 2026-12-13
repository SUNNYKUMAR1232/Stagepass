# Release runbook

Run commands from the repository root with Docker Compose v2. Keep the local developer database in compose.yaml separate from compose.release.yaml.

## Local release check

Run `node deploy/check.cjs` with port 8180 free. This builds an isolated Compose project, migrates a fresh database and checks the frontend, API access control, private metrics boundary and readiness. The script removes the randomly named project and its temporary volume on exit. It does not start a public site.

## Single-host deployment

1. Choose an HTTPS hostname and point it at the existing edge proxy. Provision disk space, database backups and a restore target. Build on a capable host or CI runner when the target has limited RAM.
2. Create an untracked file named .env.release on the target with DB_PASSWORD, JWT_SECRET, METRICS_TOKEN and APP_ORIGIN. Use three independent random 32-byte hex values and an exact origin such as https://tickets.example.org without a trailing slash. Restrict access to the deployment account. Preserve DB_PASSWORD across restarts.
3. Run `docker compose --env-file .env.release -f compose.release.yaml config -q`. Back up existing data before applying migrations. Run `docker compose --env-file .env.release -f compose.release.yaml up -d --build --wait`. The migration container should exit successfully. Check with `docker compose --env-file .env.release -f compose.release.yaml ps -a`.
4. Configure the existing TLS proxy to forward the chosen hostname to 127.0.0.1:8180 on the Docker host. The release web service serves static files and forwards /api/ privately. Never forward the database port. Health and metrics are internal.
5. Set EDGE_PROXY_IP in .env.release to the immediate trusted host proxy address as observed inside the web container. It defaults to loopback. The outer proxy must overwrite forwarded headers. Caddy resolves the client from trusted proxy addresses and sends a single address to the isolated API. Compose uses TRUSTED_PROXY=web-hop only for that private hop. Never expose the API port in this mode. Validate quota separation from two real clients before opening traffic. An incorrect edge address can make all clients share one quota.
6. Provision an administrator via the API container with ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD supplied through the operator environment. Run `docker compose --env-file .env.release -f compose.release.yaml exec -T -e ADMIN_EMAIL -e ADMIN_NAME -e ADMIN_PASSWORD api node apps/backend/dist/admin.js`. Clear the temporary variables. Verify sign-in, publishing, booking and cancellation over HTTPS.

Example host Caddy configuration, replacing the example domain with the configured hostname:

```caddyfile
tickets.example.org {
  reverse_proxy 127.0.0.1:8180
}
```

## Rollback

Record the deployed revision and retain prior image digests. Stop writes during database recovery. Redeploy the previous compatible images if the schema is backward compatible. Otherwise restore the pre-release backup into a separate database, verify counts and inventory constraints, then switch traffic. Do not remove the persistent database volume during a rollback.

The smoke test uses loopback HTTP. Public TLS, DNS, external monitoring, backups and NanoVercel configuration require the actual deployment environment.

## Local recovery drill

Run `node deploy/check.cjs` with Docker available and loopback port 8180 free. The disposable Compose project creates a synthetic event and 25 seats, writes a custom-format PostgreSQL dump inside the database container, and restores it to a second database. The check compares the event price and seat counts, then attempts to exceed capacity and requires a constraint violation. Teardown removes the temporary project and archive. Staging still needs a timed recovery exercise using the actual backup storage and retention configuration.
