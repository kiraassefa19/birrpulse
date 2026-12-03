/**
 * Makes the Android release build Play-ready, and keeps it that way after `expo prebuild` regenerates android/.
 *  - signs with the release keystore described in keystore.properties (or BIRRPULSE_* environment variables),
 *    and refuses to produce a release build that would be signed with the public debug key
 *  - keeps versionCode/versionName in step with app config
 */
const { withAppBuildGradle } = require('@expo/config-plugins');

const MARK = '// birrpulse-release';

const SIGNING = `
${MARK}: signing
def releaseProps = new Properties()
def releasePropsFile = rootProject.file('../keystore.properties')
if (releasePropsFile.exists()) releasePropsFile.withInputStream { releaseProps.load(it) }
def releaseSecret = { String key, String env -> releaseProps.getProperty(key) ?: System.getenv(env) }
def releaseStore = releaseSecret('storeFile', 'BIRRPULSE_STORE_FILE')
`;

function apply(gradle, { versionCode, versionName }) {
  let out = gradle;

  if (!out.includes(`${MARK}: signing`)) out = out.replace(/\nandroid \{/, `${SIGNING}\nandroid {`);

  if (!out.includes(`${MARK}: release config`)) {
    out = out.replace(
      /(signingConfigs \{)/,
      `$1\n        ${MARK}: release config\n        release {\n            if (releaseStore) {\n                storeFile file(releaseStore)\n                storePassword releaseSecret('storePassword', 'BIRRPULSE_STORE_PASSWORD')\n                keyAlias releaseSecret('keyAlias', 'BIRRPULSE_KEY_ALIAS')\n                keyPassword releaseSecret('keyPassword', 'BIRRPULSE_KEY_PASSWORD')\n            }\n        }`,
    );
  }

  // The release build type must use the release key, never the debug one.
  out = out.replace(
    /(buildTypes \{[\s\S]*?release \{\n)([\s\S]*?)signingConfig signingConfigs\.debug/,
    (_m, head, mid) => `${head}${mid.replace(/\s*\/\/ Caution![^\n]*\n\s*\/\/ see[^\n]*\n/, '\n')}signingConfig releaseStore ? signingConfigs.release : null`,
  );

  out = out.replace(/versionCode \d+/, `versionCode ${versionCode}`).replace(/versionName "[^"]*"/, `versionName "${versionName}"`);

  if (!out.includes(`${MARK}: guard`)) {
    out += `
${MARK}: guard
gradle.taskGraph.whenReady { graph ->
    def wantsRelease = graph.allTasks.any { it.name.toLowerCase().contains('release') && (it.name.startsWith('bundle') || it.name.startsWith('assemble') || it.name.startsWith('package')) }
    if (wantsRelease && !releaseStore) {
        throw new GradleException('No release keystore. Run scripts/make-keystore.sh, or set storeFile in keystore.properties (see keystore.properties.example). A release signed with the debug key cannot be published.')
    }
}
`;
  }
  return out;
}

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    c.modResults.contents = apply(c.modResults.contents, {
      versionCode: config.android?.versionCode ?? 1,
      versionName: config.version ?? '1.0.0',
    });
    return c;
  });
module.exports.apply = apply;
