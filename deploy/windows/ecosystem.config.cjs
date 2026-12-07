/**
 * PM2 process configuration for persistent local Windows / Linux PC hosting.
 * Serves both the REST API and the built React production SPA from one lightweight Node process.
 *
 * Usage:
 *   npm run build
 *   npx pm2 start deploy/windows/ecosystem.config.cjs
 *   npx pm2 save
 */
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..', '..');

module.exports = {
  apps: [
    {
      name: 'qurvanta-server',
      cwd: repoRoot,
      script: path.join(repoRoot, 'apps', 'api', 'dist', 'index.js'),
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      min_uptime: '10s',
      max_restarts: 15,
      restart_delay: 3000,
      kill_timeout: 10000,
      env: {
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: 4000,
      },
      out_file: path.join(repoRoot, 'logs', 'pm2-out.log'),
      error_file: path.join(repoRoot, 'logs', 'pm2-error.log'),
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
    },
  ],
};
