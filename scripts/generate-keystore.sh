#!/usr/bin/env bash
# Generates a private Android release keystore locally (NEVER commit to Git!).
# Requires JDK `keytool`.
set -euo pipefail

OUT="${1:-qurvanta-release.jks}"
ALIAS="${2:-qurvanta}"

if [[ -f "$OUT" ]]; then
  echo "Refusing to overwrite existing keystore: $OUT" >&2
  exit 1
fi

echo "Generating 4096-bit RSA Android release keystore at: $OUT (alias: $ALIAS)"
keytool -genkeypair -v \
  -keystore "$OUT" \
  -alias "$ALIAS" \
  -keyalg RSA \
  -keysize 4096 \
  -validity 10000 \
  -dname "CN=QURVANTA, OU=Mobile, O=QURVANTA, L=Global, S=Global, C=US"

echo ""
echo "✓ Keystore created. Keep $OUT and its passwords in a secure password manager."
echo "✓ To configure GitHub Actions release signing, run:"
echo "    base64 -w 0 \"$OUT\"   # copy into secret ANDROID_KEYSTORE_BASE64"
echo "  And also add GitHub Secrets:"
echo "    ANDROID_KEYSTORE_PASSWORD"
echo "    ANDROID_KEY_ALIAS=$ALIAS"
echo "    ANDROID_KEY_PASSWORD"
