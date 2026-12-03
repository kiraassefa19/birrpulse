/**
 * Release builds leave out the development client (its launcher menu, extra permissions) and anything debug-only.
 * Set BIRRPULSE_RELEASE=1 (the build scripts and eas.json do) for a store build.
 */
const release = process.env.BIRRPULSE_RELEASE === '1' || process.env.EAS_BUILD_PROFILE === 'production';

module.exports = {
  expo: {
    name: 'BirrPulse',
    slug: 'birrpulse',
    version: '1.0.0',
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    icon: './assets/icon.png',
    platforms: ['android'],
    splash: { image: './assets/splash-icon.png', resizeMode: 'contain', backgroundColor: '#0B1020' },
    android: {
      package: 'com.birrpulse.app',
      // Play rejects an upload whose versionCode is not higher than the last one. Raise it for every release.
      versionCode: 1,
      // Message history is private and must not be copied to the user's Google Drive backup.
      allowBackup: false,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundImage: './assets/adaptive-background.png',
        monochromeImage: './assets/adaptive-icon-monochrome.png',
        backgroundColor: '#0B1020',
      },
      permissions: ['android.permission.READ_SMS', 'android.permission.RECEIVE_SMS', 'android.permission.POST_NOTIFICATIONS'],
      // Pulled in by development tooling; a store build has no use for them. (VIBRATE stays: haptics and alerts use it.)
      blockedPermissions: ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE'],
    },
    plugins: [
      ...(release ? [] : ['expo-dev-client']),
      ['expo-build-properties', { android: { minSdkVersion: 28, compileSdkVersion: 36, targetSdkVersion: 36 } }],
      'expo-background-task',
      'expo-notifications',
      '@react-native-community/datetimepicker',
      './plugins/gradle-release',
      ['./plugins/splash-android', { background: '#0B1020' }],
      './plugins/sms-receiver',
      './plugins/widgets',
    ],
  },
};
