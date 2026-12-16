// Expo config plugin. Runs during `expo prebuild` and APPENDS to the generated android/app/build.gradle:
//  - release signing from env vars (KEYSTORE_PATH, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD),
//  - versionCode / versionName from GITHUB_RUN_NUMBER / APP_VERSION.
// It never edits the template's own blocks, so it keeps working when the template changes.
// Without the env vars the build falls back to the template's debug key and version 1.0.0.
const { withAppBuildGradle } = require('expo/config-plugins');

const BLOCK = `
// SSE_SIGNING (added by plugins/withSigning.js)
def sseKeystore = System.getenv("KEYSTORE_PATH")
if (sseKeystore) {
    android {
        signingConfigs {
            sse {
                storeFile = file(sseKeystore)
                storePassword = System.getenv("KEYSTORE_PASSWORD") ?: ""
                keyAlias = System.getenv("KEY_ALIAS") ?: ""
                keyPassword = System.getenv("KEY_PASSWORD") ?: ""
            }
        }
        buildTypes {
            release {
                signingConfig = signingConfigs.sse
            }
        }
    }
}
android {
    defaultConfig {
        versionCode = Integer.parseInt(System.getenv("GITHUB_RUN_NUMBER") ?: "1")
        versionName = System.getenv("APP_VERSION") ?: "1.0.0"
    }
}
`;

module.exports = function withSigning(config) {
  return withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('SSE_SIGNING')) {
      c.modResults.contents += BLOCK;
    }
    return c;
  });
};
