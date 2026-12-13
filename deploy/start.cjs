// NanoVercel assigns PORT and terminates HTTPS on the same machine.
process.env.NODE_ENV = 'production'
process.env.SERVE_WEB = '1'
process.env.TRUSTED_PROXY ??= '127.0.0.1'
require('../apps/backend/dist/main.js')
