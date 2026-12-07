# Backup & Disaster Recovery Strategy

## 1. One-Click Secret-Redacted Admin Snapshot

Super Admins and Admins can export all 23 collections as a single versioned JSON snapshot from:

- **UI:** Admin Dashboard → **Export Backup JSON** (or Module **18. System Settings**)
- **API:** `GET /api/admin/backup/export` (requires `admin` or `super_admin` token)

**Automatic secret redaction:** Password hashes (`passwordHash`), verification/reset token hashes, encrypted Resend API keys, SMTP passwords, and custom storage gateway tokens are scrubbed before export so backup archives never leak credentials.

## 2. Automated Local File Mode Backup (Windows Task / Cron)

When running in `local` DataStore mode, back up:

1. `data/qurvanta-db.json` (23 collections; written atomically via temp file + rename)
2. `storage/` (uploaded course audio + student recitation recordings)
3. Store `.env` separately inside an encrypted password manager (never alongside public backups).

Example Windows PowerShell daily backup command:

```powershell
$Stamp = Get-Date -Format 'yyyy-MM-dd'
$Dest = "D:\Backups\qurvanta\$Stamp"
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
Copy-Item ".\data\qurvanta-db.json" "$Dest\qurvanta-db.json"
robocopy ".\storage" "$Dest\storage" /MIR /R:2 /W:5
```

## 3. Cloud Firestore Backup

When running in `firestore` mode, schedule managed Google Cloud Firestore exports to a versioned GCS bucket:

```bash
gcloud firestore export gs://<YOUR_BACKUP_BUCKET>/qurvanta-$(date +%F) \
  --project=<FIREBASE_PROJECT_ID>
```

## 4. Recovery & Verification Drill

1. Stop `qurvanta-server` (`pm2 stop qurvanta-server`).
2. Restore `data/qurvanta-db.json` (or run `gcloud firestore import`) and restore `storage/`.
3. Restart `qurvanta-server` (`pm2 start qurvanta-server`).
4. Confirm `/api/health` returns `200 OK` and verify Quran verse count, user accounts, and an audio playback stream.
5. Re-enter encrypted email/storage secrets in Admin Panel if restoring from a redacted snapshot.
