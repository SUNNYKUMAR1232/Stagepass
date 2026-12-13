const { randomBytes } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const project = 'stagepass-check-' + randomBytes(8).toString('hex')
const env = {
  ...process.env, DB_PASSWORD: randomBytes(32).toString('hex'),
  JWT_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: 'https://localhost'
}
function compose(...args) {
  execFileSync('docker', ['compose', '-p', project, '-f', 'compose.release.yaml', ...args],
    { env, stdio: 'inherit' })
}
function verifyRestore() {
  // Both databases and the archive live only in this disposable Compose project.
  const db = (...args) => compose('exec', '-T', 'db', ...args)
  const sql = (database, statement) =>
    db('psql', '-X', '-U', 'stagepass', '-d', database, '-v', 'ON_ERROR_STOP=1', '-c', statement)
  sql('stagepass', `
    WITH sample AS (
      INSERT INTO events (id, event_code, name, venue, category, starts_at, ticket_price_minor)
      VALUES (gen_random_uuid(), 'RESTORE', 'Restore test', 'Hall', 'concert', now() + interval '1 day', 2500)
      RETURNING id
    )
    INSERT INTO event_inventory (event_id, total_seats, available_seats) SELECT id, 25, 25 FROM sample
  `)
  db('pg_dump', '-U', 'stagepass', '-Fc', '-f', '/tmp/check.dump', 'stagepass')
  db('createdb', '-U', 'stagepass', 'restored')
  db('pg_restore', '-U', 'stagepass', '--exit-on-error', '-d', 'restored', '/tmp/check.dump')
  sql('restored', `
    DO $verify$ BEGIN
      IF (SELECT count(*) FROM events e JOIN event_inventory i ON i.event_id = e.id
          WHERE e.event_code = 'RESTORE' AND e.ticket_price_minor = 2500
          AND i.total_seats = 25 AND i.available_seats = 25) <> 1 THEN
        RAISE EXCEPTION 'Restored inventory did not match';
      END IF;
      BEGIN
        UPDATE event_inventory SET available_seats = total_seats + 1;
        RAISE EXCEPTION 'Restored capacity check missing';
      EXCEPTION WHEN check_violation THEN NULL;
      END;
    END $verify$;
  `)
  console.log('PASS: restored event, seat totals and inventory constraint')
}
async function check() {
  try {
    compose('up', '--build', '--wait', '--wait-timeout', '150')
    const base = 'http://127.0.0.1:8180'
    const home = await fetch(base)
    assert.equal(home.status, 200)
    assert.match(await home.text(), /Stagepass/)
    assert.equal((await fetch(base + '/api/events')).status, 401)
    const contract = await (await fetch(base + '/api/openapi.json')).json()
    assert.ok(contract.paths['/api/events/{id}/book'])
    assert.equal((await fetch(base + '/metrics')).status, 404)
    compose('exec', '-T', 'api', 'node', '-e',
      "fetch('http://127.0.0.1:3000/health/ready').then(r=>process.exit(r.status===200?0:1))")
    verifyRestore()
    console.log('PASS: frontend 200, protected events 401, private metrics 404, API readiness 200')
  } catch (error) {
    compose('logs', '--tail', '12', 'api', 'web', 'migrate')
    throw error
  } finally {
    compose('down', '--volumes', '--rmi', 'local')
  }
}
check().catch(error => { console.error(error.message); process.exitCode = 1 })
