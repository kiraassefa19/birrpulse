#!/usr/bin/env node
/**
 * Applies the release settings to the existing android/ folder without a full prebuild (which regenerates everything),
 * then checks the result. Usage: node scripts/prepare-release.js
 */
const fs = require('fs');
const path = require('path');
const config = require('../app.config.js').expo;
const { apply } = require('../plugins/gradle-release');

const gradlePath = path.join(__dirname, '../android/app/build.gradle');
if (!fs.existsSync(gradlePath)) {
  console.error('No android/ folder. Run `npx expo prebuild --platform android` first.');
  process.exit(1);
}
const before = fs.readFileSync(gradlePath, 'utf8');
const after = apply(before, { versionCode: config.android.versionCode, versionName: config.version });
if (after !== before) fs.writeFileSync(gradlePath, after);

const problems = [];
if (!fs.existsSync(path.join(__dirname, '../keystore.properties')) && !process.env.BIRRPULSE_STORE_FILE) problems.push('No release keystore: run scripts/make-keystore.sh');
if (/release \{\s*signingConfig signingConfigs\.debug/.test(after.slice(after.indexOf('buildTypes')))) problems.push('Release build is still signed with the debug key');
if (config.android.allowBackup !== false) problems.push('allowBackup should be false');
// Development tooling adds permissions a store build must not request; mark them removed in the merged manifest.
const manifest = path.join(__dirname, '../android/app/src/main/AndroidManifest.xml');
if (fs.existsSync(manifest)) {
  let xml = fs.readFileSync(manifest, 'utf8');
  const original = xml;
  for (const perm of config.android.blockedPermissions) {
    const line = new RegExp(`\\s*<uses-permission android:name="${perm.replace(/\./g, '\\.')}"[^>]*/>`);
    xml = xml.replace(line, `\n  <uses-permission android:name="${perm}" tools:node="remove"/>`);
  }
  if (xml !== original) fs.writeFileSync(manifest, xml);
}

console.log(`versionName ${config.version}, versionCode ${config.android.versionCode}`);
if (problems.length) {
  console.error('\nNot ready for Play:\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log('Release configuration looks good.');
