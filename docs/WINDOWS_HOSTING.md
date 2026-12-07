# Local Windows PC Hosting (PM2 & Auto-Startup)

QURVANTA is engineered to run efficiently as a single lightweight Node.js process on a home or school Windows PC (~60–120 MB RAM), serving both the REST API (`/api/*`) and the compiled React SPA + PWA (`apps/web/dist`).

## 1. Install Prerequisites on Windows

1. Install **Node.js 22 LTS** from [nodejs.org](https://nodejs.org/).
2. Install **PM2** globally in PowerShell:
   ```powershell
   npm install -g pm2
   ```
3. Configure `.env` in the repository root with:
   ```env
   NODE_ENV=production
   HOST=0.0.0.0
   PORT=4000
   APP_URL=https://learn.yourdomain.com
   LOCAL_JWT_SECRET=<generated-96-hex-secret>
   SETTINGS_ENCRYPTION_KEY=<generated-64-hex-secret>
   ```

## 2. Build & Start with PM2

```powershell
npm ci
npm run build
powershell -ExecutionPolicy Bypass -File .\deploy\windows\start-qurvanta.ps1
```

Verify the server:

```powershell
Invoke-RestMethod http://127.0.0.1:4000/api/health
pm2 status
pm2 logs qurvanta-server --lines 50
```

## 3. Auto-Start on Windows Restart

Open **PowerShell as Administrator** and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\windows\install-windows-startup.ps1 -IncludeCloudflared
```

This creates a Windows Scheduled Task (`QURVANTA-Server`) triggered 15 seconds after system startup (even without an interactive user login), restarts automatically up to 3 times on crash, and logs to `logs/pm2-out.log` and `logs/pm2-error.log`.

To uninstall the startup task:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\windows\uninstall-windows-startup.ps1
```

## 4. Graceful Shutdown & Low Resource Notes

- `apps/api/src/index.ts` catches `SIGINT` and `SIGTERM`, closes the HTTP listener cleanly, flushes atomic JSON writes, and exits within PM2's 10-second `kill_timeout`.
- `max_memory_restart` is capped at `512M` inside `deploy/windows/ecosystem.config.cjs`.
- Ensure Windows Power Options disable automatic Sleep/Hibernation when serving students remotely.
