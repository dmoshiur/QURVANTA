<div align="center">
  <img src="apps/web/public/brand/qurvanta-logo-sm.png" alt="QURVANTA Logo" width="140" />
  <h1>QURVANTA</h1>
  <p><strong>Learn • Recite • Understand</strong></p>
  <p>Production-grade multilingual Quran Learning Platform for Web, PWA, Desktop, and Android (Tauri 2).</p>
</div>

---

## Overview

**QURVANTA** is a full-stack, offline-first Learning Management System (LMS) crafted for structured, respectful Quran education across **6 languages**:

- **বাংলা (`bn`)** — Bengali (Muhiuddin Khan translation)
- **English (`en`)** — English (Saheeh International)
- **简体中文 (`zh`)** — Simplified Chinese (Muhammad Makin)
- **日本語 (`ja`)** — Japanese (Ryoichi Mita)
- **हिन्दी (`hi`)** — Hindi (Suhel Farooq Khan & Saifur Rahman Nadwi)
- **Türkçe (`tr`)** — Turkish (Diyanet İşleri)

All Quranic text uses **verified, unchanged Arabic Uthmani script** (sourced from QuranEnc.com / Tanzil, never AI-generated), paired with scholar review workflows for Tajweed and Makharij instruction.

## Key Features

- **Structured 8-Level Curriculum**
  - **Level 01:** Arabic Alphabet (28 Letters + interactive RTL lab)
  - **Level 02:** Letter Recognition (Isolated, Initial, Medial, Final contextual shapes + 6 right-only connectors)
  - **Level 03:** Harakat & Vowels (Fatha, Kasra, Damma, Tanween, Sukoon, Tashdeed, Madd)
  - **Level 04:** Word Formation (2- and 3-letter connected drills)
  - **Level 05:** Sentence Formation & Fluency
  - **Level 06:** Quran Reading (30 complete verified Surahs bundled, 114 headers, expandable to all 6,236 verses; word-by-word toggle, verse audio, bookmarks, offline download)
  - **Level 07:** Tajweed & Makharij (Makharij, Sifaat, Noon Sakinah, Tanween, Meem Sakinah, Ghunna, Madd, Waqf & Ibtida with classical citations)
  - **Level 08:** Advanced Recitation (Complete Surah preparation & teacher rubric evaluation)
- **Audio & Recitation Studio**
  - Global persistent audio player (seek, queue, repeat off/one/queue, 0.5×–1.5× speed, HTTP 206 streaming, MediaSession lock-screen controls, word-timing highlight, IndexedDB offline caching).
  - Unuploaded audio gracefully falls back to an **explicitly labeled synthetic preview**; admins can upload verified, licensed recordings with reciter & license attribution.
  - Browser & Android microphone voice recording (`MediaRecorder` + live `AnalyserNode` meter), offline draft storage, teacher submission, 4-axis grading rubric (**Makharij, Harakat, Tajweed, Fluency**), and explicit disclaimer noting that automated speech recognition cannot reliably verify Quranic Makharij or Tajweed.
- **Role-Based Portals & 19-Module Admin Dashboard**
  - Server-enforced RBAC roles: `super_admin`, `admin`, `teacher`, `student`, `parent` (mirrored in `firebase/firestore.rules`).
  - **Student Dashboard:** Daily study goal, XP, streaks, achievements, spaced-repetition reviews, homework, offline status.
  - **Teacher Portal:** Student roster, homework assignments, recitation review queue with 4-axis rubric.
  - **Parent Portal:** Link child student accounts by email, inspect completed lessons, quiz history, and teacher feedback.
  - **19-Module Admin Panel:** Analytics, Users, Teachers, Languages, Courses, Lessons, Alphabet, Quran Content, Audio Assets, Translations, Tajweed Review, Quizzes, Progress Reports, Storage Gateway, Email Config & Logs, Custom SMTP, Resend API, System Settings & Redacted Backups, Audit Logs.
- **Dual-Mode Storage & Zero-Plaintext Secrets**
  - Automatically uses **Firebase Auth + Cloud Firestore** (23 collections + indexes + security rules) when Firebase Admin credentials are provided, or falls back cleanly to **LocalFileStore** (atomic JSON persistence with `scrypt` password hashing & HMAC-SHA256 JWTs) for instant self-hosting and offline development.
  - Primary **Resend API** + secondary **Custom SMTP (Nodemailer)** email engine with **AES-256-GCM encrypted credentials**, delivery logs, deduplication, and 6-language templates.
  - Pluggable **Storage Adapter** supporting Local Disk, Firebase Storage, and an existing **Custom Storage Gateway** (strictly env/admin configured — zero invented endpoints).
- **Offline-First Architecture**
  - Powered by **IndexedDB (`qurvanta-offline-v1`)** and PWA Service Worker (`public/sw.js`).
  - Downloadable level packages, Surah packs, and audio blobs; idempotent offline sync queue with monotonic progress conflict resolution.
- **Native Android App (Tauri 2)**
  - Package ID `com.qurvanta.app`, native Android Google Account Picker via **AndroidX Credential Manager** (`GoogleAuthPlugin.kt`), microphone permissions, `qurvanta://` deep links, emerald/gold brand icons & splash screen, and automated GitHub Actions APK release workflow.

## Monorepo Layout

```text
QURVANTA/
├── apps/
│   ├── api/                 # Express + TypeScript REST API & SPA server
│   └── web/                 # React 19 + Vite 6 + Tailwind CSS v4 + PWA
├── packages/
│   └── shared/              # Shared TypeScript domain types, RBAC matrix, Zod schemas
├── src-tauri/               # Tauri 2 Rust core + Android Credential Manager Kotlin plugin
├── firebase/                # Firestore Security Rules (23 collections) & composite indexes
├── deploy/windows/          # PM2 ecosystem, PowerShell startup scripts, Cloudflare Tunnel config
├── scripts/                 # Quran dataset extractor, Android template patcher, icon & keystore scripts
├── docs/                    # Installation, hosting, tunnel, storage, backup, security & Android guides
└── .github/workflows/       # CI test pipeline & Android APK Release workflow
```

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template & generate strong secrets
cp .env.example .env

# 3. Build shared, backend, and frontend workspaces
npm run build

# 4. Run automated API unit & integration tests
npm run test -w @qurvanta/api

# 5. Start the production server (serves API + built React SPA on http://localhost:4000)
npm start
```

For hot-reload development (`:5173` web + `:4000` API):

```bash
npm run dev
```

On first launch, visit `/setup-admin` (or click **First-Time Super Admin Setup** on `/auth`) to create your initial `super_admin` account. That endpoint locks permanently once a Super Admin exists — no default or hardcoded admin passwords are ever shipped.

### Expanding to All 114 Complete Surahs (6,236 Verses)

The repository bundles 114 verified Surah headers and 30 full Surahs (Al-Fatihah, Al-Mulk, and Surahs 87–114 of Juz ‘Amma = 325 verses) for fast offline boot. To import all 114 complete Surahs from the same verified QuranEnc/Tanzil datasets:

```bash
node scripts/extract-quran-data.mjs --all
npm run build -w @qurvanta/api
npm run seed:force -w @qurvanta/api
```

## Documentation

- [Installation & Environment Setup](docs/INSTALLATION.md)
- [Local Windows PC Hosting (PM2 & Auto-Startup)](docs/WINDOWS_HOSTING.md)
- [Cloudflare Tunnel Remote Access](docs/CLOUDFLARE_TUNNEL.md)
- [Custom Storage Gateway Adapter](docs/STORAGE_GATEWAY.md)
- [Backup & Disaster Recovery](docs/BACKUP_AND_RECOVERY.md)
- [Firebase Auth, Firestore Rules & Security](docs/SECURITY_AND_FIREBASE.md)
- [Tauri 2 Android APK Build & Signing](docs/ANDROID_BUILD.md)

## Licensing & Attributions

- Application code: **MIT License** (see [LICENSE](LICENSE)).
- Bundled Quran text & translations: **CC-BY-SA 4.0 / Unlicense** via `risan/quran-json` (QuranEnc.com & Tanzil.net) and `fawazahmed0/quran-api`. See full scholarly credits inside `apps/api/src/db/data/quran.verified.json` and `LICENSE`.
