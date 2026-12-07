# Security Architecture & Firebase Setup

## 1. Defense-in-Depth Controls

- **Server-Authoritative RBAC:** Client claims are never trusted alone. Every authenticated request resolves the user's authoritative role (`super_admin`, `admin`, `teacher`, `student`, `parent`) from the database (`users` collection).
- **Encrypted Provider Secrets:** Resend API keys, SMTP passwords, and custom storage gateway tokens are encrypted with **AES-256-GCM** using `SETTINGS_ENCRYPTION_KEY` before saving to `systemSettings`. API responses only ever return masked flags (`hasResendApiKey`, `hasSmtpPassword`).
- **No Hardcoded Admin Passwords:** First-time initialization uses the one-time `/api/auth/setup-first-admin` route, which permanently locks after creating the first `super_admin`.
- **Password Hashing (Local Mode):** Node.js `crypto.scrypt` with random 16-byte per-user salts and constant-time comparison (`crypto.timingSafeEqual`).
- **Path Traversal Protection:** Storage keys pass through `sanitizeStorageKey()` and resolved file paths are asserted to remain inside the storage root.
- **Private Student Recordings:** `/api/recordings/:id/stream` requires authentication and restricts access strictly to the recording owner, their assigned teacher, linked parent (if granted), or admins. Service Worker explicitly bypasses caching for `/api/recordings/`.
- **Security Headers & Rate Limiting:** Helmet, strict CORS allowlists, compression, and request rate limiting are enforced in `apps/api/src/app.ts`.
- **Audit Logging:** All role updates, user creation/deletion, CMS edits, Tajweed approvals, email/storage updates, test emails, and backup exports write immutable `auditLogs` entries with actor ID, role, IP address, and timestamp.

## 2. Deploying Firebase Rules & Indexes

Files live under `firebase/`:

- `firebase/firebase.json`
- `firebase/firestore.rules` (covers all **23 collections**)
- `firebase/firestore.indexes.json` (composite indexes for progress, quizzes, recordings, assignments, notifications, email logs, audit logs)

Deploy with Firebase CLI:

```bash
cd firebase
firebase login
firebase use <YOUR_FIREBASE_PROJECT_ID>
firebase deploy --only firestore:rules,firestore:indexes
```

## 3. Enabling Google Sign-In

1. In **Firebase Console → Authentication → Sign-in method**, enable **Email/Password** and **Google**.
2. Copy the **Web Client ID** (`*.apps.googleusercontent.com`) into `VITE_GOOGLE_WEB_CLIENT_ID`.
3. For Android APK builds, register package `com.qurvanta.app` in Firebase Console along with the **SHA-1** and **SHA-256** fingerprints of your release keystore (`keytool -list -v -keystore qurvanta-release.jks`).
4. On Android, QURVANTA calls `com.qurvanta.app.GoogleAuthPlugin` using **AndroidX Credential Manager** so learners see the genuine system Google Account Picker and exchange the verified Google ID token with Firebase Auth.
