// pm2 process for the FestiPlus API on the servers (deploy/activate.sh and rollback.sh start or reload it).
// cwd is <app-root>/current/backend, so each (re)start picks up whichever release was last switched in.
// This file is read from inside a release (<app-root>/releases/<id>/deploy), so the app root is three up.
// Settings, the port included, come from <app-root>/shared/.env (linked into every release as backend/.env).
// Cluster mode with one instance: a reload starts the new process and stops the old one once the new one listens
// (or after listen_timeout; the API tests the DB and loads its plugins before it listens).
const path = require('path')

const APP_ROOT = path.resolve(__dirname, '..', '..', '..')

module.exports = {
  apps: [
    {
      name: 'access-control-backend',
      cwd: path.join(APP_ROOT, 'current', 'backend'),
      script: 'src/app.js',
      exec_mode: 'cluster',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      listen_timeout: 15000,
      kill_timeout: 10000,
      exp_backoff_restart_delay: 200,
      time: true,
    },
  ],
}
