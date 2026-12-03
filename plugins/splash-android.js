/**
 * The Android launch screen: a dark background in the app's own colour (no white flash before the app draws) with the
 * logo and name centred. On Android 12 and later the system shows the icon on that colour; older versions show the
 * logo with the name. Kept as a plugin so it survives `expo prebuild`, which regenerates android/.
 */
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidColors, withDangerousMod } = require('@expo/config-plugins');

const BACKGROUND_XML = (size) => `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item>
    <color android:color="@color/splashscreen_background" />
  </item>
  <item android:gravity="center" android:width="${size}dp" android:height="${size}dp">
    <bitmap android:src="@drawable/splash_wordmark" android:gravity="center" />
  </item>
</layer-list>
`;

const STYLES = (name, extra) => `<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:editTextBackground">@drawable/rn_edit_text_material</item>
    <item name="colorPrimary">@color/colorPrimary</item>
    <item name="android:statusBarColor">@android:color/transparent</item>
    <item name="android:navigationBarColor">@android:color/transparent</item>
  </style>
  <style name="${name}" parent="AppTheme">
    <item name="android:windowBackground">@drawable/splash_background</item>${extra}
  </style>
</resources>
`;

module.exports = (config, options = {}) => {
  const background = options.background ?? '#0B1020';
  const wordmark = options.wordmark ?? 'assets/splash-wordmark.png';

  config = withAndroidColors(config, (c) => {
    c.modResults = AndroidConfig.Colors.assignColorValue(c.modResults, { name: 'splashscreen_background', value: background });
    return c;
  });

  return withDangerousMod(config, [
    'android',
    (c) => {
      const res = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res');
      const write = (rel, text) => {
        const file = path.join(res, rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
      };
      fs.mkdirSync(path.join(res, 'drawable-nodpi'), { recursive: true });
      fs.copyFileSync(path.join(c.modRequest.projectRoot, wordmark), path.join(res, 'drawable-nodpi/splash_wordmark.png'));
      write('drawable/splash_background.xml', BACKGROUND_XML(240));
      write('values/styles.xml', STYLES('Theme.App.SplashScreen', ''));
      write(
        'values-v31/styles.xml',
        STYLES(
          'Theme.App.SplashScreen',
          `
    <item name="android:windowSplashScreenBackground">@color/splashscreen_background</item>
    <item name="android:windowSplashScreenAnimatedIcon">@drawable/splashscreen_logo</item>`,
        ),
      );
      return c;
    },
  ]);
};
