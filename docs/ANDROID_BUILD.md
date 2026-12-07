# Tauri 2 Android APK Build & Release Signing

- **Package ID:** `com.qurvanta.app`
- **Minimum SDK:** Android 7.0 (API 24)
- **Target SDK:** Android 14 (API 34)
- **Release Tag / Title:** `v1.0.0` / `Quran Learn v1.0.0`
- **Release Asset:** `Quran-Learn-Android.apk` (+ `SHA256SUMS.txt`)

## 1. Generate a Private Release Keystore (Never Commit to Git!)

```bash
bash scripts/generate-keystore.sh qurvanta-release.jks qurvanta
```

Base64-encode the keystore for GitHub Actions:

```bash
base64 -w 0 qurvanta-release.jks
```

## 2. Add GitHub Repository Secrets & Variables

In **GitHub → Repository Settings → Secrets and variables → Actions**:

### Required Secrets (for signed production releases)
- `ANDROID_KEYSTORE_BASE64` — base64 content of `qurvanta-release.jks`
- `ANDROID_KEYSTORE_PASSWORD` — keystore password
- `ANDROID_KEY_ALIAS` — alias (e.g. `qurvanta`)
- `ANDROID_KEY_PASSWORD` — key password

### Optional Secrets / Variables (for Firebase & Remote Backend)
- Secret: `VITE_FIREBASE_API_KEY`
- Variables: `VITE_API_BASE_URL`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_GOOGLE_WEB_CLIENT_ID`

## 3. Trigger Automated Build & Release

Push tag `v1.0.0` or run **Actions → Android APK Build & Release → Run workflow**:

```bash
git tag -a v1.0.0 -m "Quran Learn v1.0.0"
git push origin v1.0.0
```

The workflow will:
1. Build `@qurvanta/shared`, `@qurvanta/api`, and `@qurvanta/web`.
2. Run all automated backend unit & integration tests.
3. Initialize Tauri 2 Android and run `node scripts/apply-android-templates.mjs` (icons, emerald/gold splash, Kotlin Credential Manager `GoogleAuthPlugin`, mic & audio permissions, `qurvanta://` deep link).
4. Compile release APKs (`aarch64` + `armv7`).
5. Zipalign, sign with `apksigner`, verify signature via `apksigner verify --verbose`, compute `SHA256SUMS.txt`, upload artifacts, and create/update GitHub Release **v1.0.0** (`Quran Learn v1.0.0`) with `Quran-Learn-Android.apk`.

*(Safety policy: If release keystore secrets are missing, the workflow never publishes an unsigned APK as the production release — it uploads the compiled unsigned APK as an Actions artifact for inspection.)*

## 4. Local Android Build

```bash
npm ci
npm run build
npm install --no-save @tauri-apps/cli@^2.2.0
npx tauri android init --ci
node scripts/apply-android-templates.mjs
npx tauri android build --apk true --target aarch64
```
