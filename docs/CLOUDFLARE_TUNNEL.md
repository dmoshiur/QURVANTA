# Cloudflare Tunnel Setup (Remote HTTPS Without Port Forwarding)

Use **Cloudflare Tunnel (`cloudflared`)** to expose your local Windows QURVANTA server securely over HTTPS with zero router port-forwarding and free SSL certificates.

## Option A: Cloudflare Zero Trust Dashboard (Recommended)

1. Install `cloudflared` on Windows:
   ```powershell
   winget install --id Cloudflare.cloudflared
   ```
2. In **Cloudflare Zero Trust → Networks → Tunnels**, click **Create a tunnel** → choose **Cloudflared**.
3. Copy the install token command and run it in an elevated PowerShell prompt:
   ```powershell
   cloudflared service install <YOUR_TUNNEL_TOKEN>
   ```
4. Under **Public Hostname**, map:
   - **Hostname:** `learn.yourdomain.com`
   - **Service:** `http://127.0.0.1:4000`
5. Update `.env` on your Windows PC:
   ```env
   APP_URL=https://learn.yourdomain.com
   CORS_ORIGINS=https://learn.yourdomain.com,http://localhost:5173,tauri://localhost,https://tauri.localhost
   ```
6. Restart PM2 (`pm2 restart qurvanta-server --update-env`).

## Option B: Locally Managed Config File

1. Authenticate and create a named tunnel:
   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create qurvanta
   cloudflared tunnel route dns qurvanta learn.yourdomain.com
   ```
2. Copy `deploy/windows/cloudflared-config.example.yml` to `C:\Users\<USER>\.cloudflared\config.yml` and replace `<TUNNEL_ID>`, `<USER>`, and `learn.yourdomain.com`.
3. Test interactively (`cloudflared tunnel run qurvanta`), then install as a Windows service (`cloudflared service install`).

## Mobile Android App API Endpoint

When building the Android APK via GitHub Actions, set repository variable:

```text
VITE_API_BASE_URL=https://learn.yourdomain.com
```

So the installed Android app communicates with your self-hosted backend over encrypted HTTPS.
