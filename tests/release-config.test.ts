import * as fs from 'fs';
import * as path from 'path';
import { makePalette } from '../src/presentation/theme-tokens';
import { APP_BUILD, APP_VERSION, SUPPORT_EMAIL } from '../src/app-info';

const root = path.join(__dirname, '..');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const config = require('../app.config.js').expo;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { apply } = require('../plugins/gradle-release');

const GRADLE = `
android {
    defaultConfig {
        versionCode 1
        versionName "0.1.0"
    }
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            minifyEnabled false
        }
    }
}
`;

describe('Play Store release configuration', () => {
  it('keeps the version shown in the app in step with the build', () => {
    expect(APP_VERSION).toBe(config.version);
  });

  it('launches on the app\'s own dark colour, so there is no white flash', () => {
    expect(config.splash.backgroundColor).toBe(makePalette('dark').bg);
    const plugin = config.plugins.find((p: unknown) => Array.isArray(p) && String(p[0]).includes('splash-android'));
    expect(plugin?.[1].background).toBe(makePalette('dark').bg);
    expect(fs.existsSync(path.join(root, 'assets/splash-wordmark.png'))).toBe(true);
  });

  it('keeps the build number shown in the app in step with the build', () => {
    expect(APP_BUILD).toBe(config.android.versionCode);
  });

  it('shows the same contact address as the privacy policy', () => {
    expect(fs.readFileSync(path.join(root, 'docs/privacy-policy.md'), 'utf8')).toContain(SUPPORT_EMAIL);
  });

  it('has a package name, a version code and the icons the build needs', () => {
    expect(config.android.package).toMatch(/^[a-z]+(\.[a-z0-9]+)+$/);
    expect(Number.isInteger(config.android.versionCode) && config.android.versionCode >= 1).toBe(true);
    for (const f of [config.icon, config.android.adaptiveIcon.foregroundImage, config.android.adaptiveIcon.monochromeImage, config.android.adaptiveIcon.backgroundImage]) expect(fs.existsSync(path.join(root, f))).toBe(true);
  });

  it('keeps private message history out of cloud backups and drops development-only permissions', () => {
    expect(config.android.allowBackup).toBe(false);
    expect(config.android.blockedPermissions).toContain('android.permission.SYSTEM_ALERT_WINDOW');
    expect(config.android.permissions).toEqual(['android.permission.READ_SMS', 'android.permission.RECEIVE_SMS', 'android.permission.POST_NOTIFICATIONS']);
  });

  it('signs the release build with the release key, never the debug key', () => {
    const out = apply(GRADLE, { versionCode: 7, versionName: '1.2.0' });
    expect(out).toContain('signingConfig releaseStore ? signingConfigs.release : null');
    expect(out).toMatch(/debug \{\s*signingConfig signingConfigs\.debug/);
    expect(out).not.toMatch(/release \{\s*signingConfig signingConfigs\.debug/);
    expect(out).toContain('versionCode 7');
    expect(out).toContain('versionName "1.2.0"');
    expect(out).toContain('No release keystore');
  });

  it('applies the gradle changes only once', () => {
    const once = apply(GRADLE, { versionCode: 2, versionName: '1.0.0' });
    expect(apply(once, { versionCode: 2, versionName: '1.0.0' })).toBe(once);
  });

  it('never commits signing keys', () => {
    const ignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
    for (const entry of ['keystore.properties', '*.jks', '*.keystore']) expect(ignore).toContain(entry);
  });
});

describe('instant bank-message alerts', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { applyManifest, TASK } = require('../plugins/sms-receiver');
  const manifest = () => ({ manifest: { 'uses-permission': [{ $: { 'android:name': 'android.permission.READ_SMS' } }], application: [{ $: {}, activity: [] }] } });

  it('adds the permission, the receiver and the headless service', () => {
    const m = applyManifest(manifest());
    const app = m.manifest.application[0];
    expect(m.manifest['uses-permission'].map((p: { $: Record<string, string> }) => p.$['android:name'])).toContain('android.permission.RECEIVE_SMS');
    expect(app.receiver[0].$).toMatchObject({ 'android:name': '.SmsReceiver', 'android:exported': 'true', 'android:permission': 'android.permission.BROADCAST_SMS' });
    expect(app.receiver[0]['intent-filter'][0].action[0].$['android:name']).toBe('android.provider.Telephony.SMS_RECEIVED');
    expect(app.service[0].$).toMatchObject({ 'android:name': '.SmsHeadlessService', 'android:exported': 'false' });
  });

  it('adds each only once', () => {
    const once = applyManifest(manifest());
    const twice = applyManifest(JSON.parse(JSON.stringify(once)));
    expect(twice).toEqual(once);
  });

  it('starts the same task the app registers', () => {
    expect(TASK).toBe('BirrPulseSmsReceived');
    expect(fs.readFileSync(path.join(root, 'src/infrastructure/background/sms-watch-task.ts'), 'utf8')).toContain(`'${TASK}'`);
    expect(fs.readFileSync(path.join(root, 'index.ts'), 'utf8')).toContain('registerHeadlessTask');
  });
});
