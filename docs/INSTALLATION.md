# Installation & Local Setup

## Prerequisites

- **Node.js 20.19+ or 22 LTS** and **npm 10+**
- Optional for Cloud mode: **Firebase project** (Authentication + Cloud Firestore + optional Cloud Storage)
- Optional for Email delivery: **Resend API key** and/or **Custom SMTP server**
- Optional for Android APK builds locally: **Rust stable**, **Java 17 (Temurin)**, **Android SDK 34**, **Android NDK 26.3** (or use GitHub Actions `.github/workflows/android-release.yml`)

## Step 1: Clone & Install

```bash
git clone https://github.com/dmoshiur/QURVANTA.git
cd QURVANTA
npm install
```

## Step 2: Configure Environment Variables

Copy `.env.example` to `.env` (never commit `.env` to Git):

```bash
cp .env.example .env
```

Generate cryptographically strong secrets for `LOCAL_JWT_SECRET` and `SETTINGS_ENCRYPTION_KEY` (32 bytes / 64 hex chars for AES-256-GCM):

```bash
node -e "console.log('LOCAL_JWT_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('SETTINGS_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
```

### Dual-Mode Behavior

- **Local Mode (default when Firebase keys are omitted):** Persists all 23 collections atomically to `./data/qurvanta-db.json` and audio files to `./storage/`. Uses `scrypt` password hashing and HMAC-SHA256 JWTs. Ideal for local development or single-PC hosting.
- **Firebase Cloud Mode:** Set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` (or `GOOGLE_APPLICATION_CREDENTIALS`) for the API, plus `VITE_FIREBASE_*` and `VITE_GOOGLE_WEB_CLIENT_ID` for the frontend.

## Step 3: Build & Verify Tests

```bash
npm run build
npm run test -w @qurvanta/api
```

## Step 4: Start & Initialize First Super Admin

```bash
npm start
```

1. Open `http://localhost:4000/api/health` — confirms `status: "ok"`, active `dataStore`, and storage adapter health.
2. Open `http://localhost:4000/setup-admin` and register the initial **Super Admin** account. Once created, the setup endpoint permanently rejects further calls (`409 Conflict`).
3. Configure **Resend API**, **Custom SMTP**, and **Storage Gateway** inside **Admin Dashboard** (modules 14–17). Secrets are encrypted server-side with AES-256-GCM before being saved.
