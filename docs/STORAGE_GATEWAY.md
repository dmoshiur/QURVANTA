# Pluggable Storage Gateway Adapter

QURVANTA supports three storage providers through a unified `StorageAdapter` interface (`apps/api/src/services/storage/adapter.ts`):

1. **`local`** — Local disk storage (`./storage/` by default) with strict path-traversal guards and HTTP `206 Partial Content` byte-range streaming for audio seeking.
2. **`custom_gateway`** — Connects to your existing HTTP storage gateway.
3. **`firebase`** — Firebase Cloud Storage bucket (when Firebase Admin credentials and `FIREBASE_STORAGE_BUCKET` are configured).

## Zero Invented Endpoints Policy

QURVANTA **never** hardcodes or guesses custom storage gateway URLs, path structures, or credentials. If `STORAGE_PROVIDER=custom_gateway` is selected before all required endpoint templates are supplied, the adapter reports `configured: false` in `/api/admin/storage` health checks and safely delegates uploads/reads to the configured fallback (`STORAGE_FALLBACK_PROVIDER=local`).

## Required Information to Activate Custom Storage Gateway

Provide these values either in `.env` **or** directly in **Admin Dashboard → 14. Storage Gateway** (where the API key is encrypted with AES-256-GCM at rest):

| Setting / Env Var | Description | Example |
|---|---|---|
| `CUSTOM_STORAGE_BASE_URL` | Gateway base HTTPS origin | `https://storage.yourdomain.com` |
| `CUSTOM_STORAGE_API_KEY` | Bearer / API key token (server-only) | `<secret-token>` |
| `CUSTOM_STORAGE_AUTH_HEADER` | Auth header name | `Authorization` or `X-API-Key` |
| `CUSTOM_STORAGE_AUTH_SCHEME` | Prefix scheme (leave empty for raw key) | `Bearer` |
| `CUSTOM_STORAGE_UPLOAD_PATH` | Upload endpoint (`PUT`/`POST`, `:key` placeholder optional) | `/v1/objects/:key` |
| `CUSTOM_STORAGE_DOWNLOAD_PATH` | Download/stream endpoint (supports `Range` header) | `/v1/objects/:key` |
| `CUSTOM_STORAGE_DELETE_PATH` | Object deletion endpoint | `/v1/objects/:key` |
| `CUSTOM_STORAGE_METADATA_PATH` | `HEAD`/metadata endpoint (optional) | `/v1/objects/:key` |
| `CUSTOM_STORAGE_HEALTH_PATH` | Gateway health endpoint | `/health` |
| `CUSTOM_STORAGE_TIMEOUT_MS` | Request timeout in milliseconds | `15000` |

## Audio Asset Metadata Schema

Every uploaded recitation or course audio file records a consistent `AudioAssetEntity` document in the `audioAssets` collection containing: `storageProvider`, `storageKey`, `storageUrl`, `mimeType`, `sizeBytes`, `checksumSha256`, `durationSeconds`, `reciterName`, `license`, `verificationStatus`, and optional `wordTimings` for synchronized Quran word highlighting.
