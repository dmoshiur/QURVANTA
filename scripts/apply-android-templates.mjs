#!/usr/bin/env node
/**
 * Applies QURVANTA brand icons, emerald/gold splash theme, native Kotlin
 * Credential Manager GoogleAuthPlugin, AndroidManifest permissions & deep links,
 * and Credential Manager Gradle dependencies into `src-tauri/gen/android`.
 *
 * Run after `npx tauri android init --ci`. Idempotent.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'src-tauri', 'gen', 'android');
const appDir = path.join(androidDir, 'app');
const templatesDir = path.join(root, 'src-tauri', 'android-templates');

if (!fs.existsSync(appDir)) {
  console.error('Error: src-tauri/gen/android/app not found. Run `npx tauri android init --ci` first.');
  process.exit(1);
}

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

// 1. Copy mipmap launcher icons & emerald/gold values
copyRecursive(path.join(templatesDir, 'res'), path.join(appDir, 'src', 'main', 'res'));
console.log('✓ Copied Android icons & splash resources');

// 2. Copy native Kotlin GoogleAuthPlugin (AndroidX Credential Manager)
const kotlinPkgDir = path.join(appDir, 'src', 'main', 'java', 'com', 'qurvanta', 'app');
fs.mkdirSync(kotlinPkgDir, { recursive: true });
fs.copyFileSync(
  path.join(templatesDir, 'GoogleAuthPlugin.kt'),
  path.join(kotlinPkgDir, 'GoogleAuthPlugin.kt'),
);
console.log('✓ Installed com.qurvanta.app.GoogleAuthPlugin');

// 3. Patch AndroidManifest.xml with audio, mic, network permissions & qurvanta:// deep link
const manifestPath = path.join(appDir, 'src', 'main', 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.WAKE_LOCK',
];

for (const perm of permissions) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      '<application',
      `    <uses-permission android:name="${perm}" />\n    <application`,
    );
  }
}

if (!manifest.includes('android.hardware.microphone')) {
  manifest = manifest.replace(
    '<application',
    `    <uses-feature android:name="android.hardware.microphone" android:required="false" />\n    <application`,
  );
}

if (!manifest.includes('android:scheme="qurvanta"')) {
  manifest = manifest.replace(
    '</activity>',
    `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="qurvanta" />
            </intent-filter>
        </activity>`,
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('✓ Patched AndroidManifest.xml permissions & deep linking');

// 4. Patch app/build.gradle.kts with AndroidX Credential Manager + Google ID + Coroutines
const gradlePath = path.join(appDir, 'build.gradle.kts');
if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, 'utf8');
  const depsMarker = 'androidx.credentials:credentials';
  if (!gradle.includes(depsMarker)) {
    const snippet = `
    // QURVANTA native Google Sign-In via official AndroidX Credential Manager
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
`;
    gradle = gradle.replace(/dependencies\s*\{/, `dependencies {${snippet}`);
    fs.writeFileSync(gradlePath, gradle, 'utf8');
    console.log('✓ Added Credential Manager dependencies to app/build.gradle.kts');
  }
}

// 5. Optional: inject release signing from keystore.properties if provided externally (never committed)
const ksPropsPath = path.join(androidDir, 'keystore.properties');
if (process.env.ANDROID_KEYSTORE_PATH && process.env.ANDROID_KEY_ALIAS) {
  const props = [
    `storeFile=${process.env.ANDROID_KEYSTORE_PATH}`,
    `storePassword=${process.env.ANDROID_KEYSTORE_PASSWORD || ''}`,
    `keyAlias=${process.env.ANDROID_KEY_ALIAS}`,
    `keyPassword=${process.env.ANDROID_KEY_PASSWORD || ''}`,
  ].join('\n');
  fs.writeFileSync(ksPropsPath, props, { mode: 0o600 });
  console.log('✓ Wrote ephemeral keystore.properties from environment variables');
}
