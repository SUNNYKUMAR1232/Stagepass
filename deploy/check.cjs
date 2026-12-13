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
    console.log('PASS: frontend 200, protected events 401, private metrics 404, API readiness 200')
  } catch (error) {
    compose('logs', '--tail', '12', 'api', 'web', 'migrate')
    throw error
  } finally {
    compose('down', '--volumes', '--rmi', 'local')
  }
}
check().catch(error => { console.error(error.message); process.exitCode = 1 })
