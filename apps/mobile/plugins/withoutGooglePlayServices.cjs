const { withAppBuildGradle } = require('expo/config-plugins')

// expo-dev-client ships Google's code scanner (Play services + ML Kit) in
// debug builds for its "scan QR" button. ML Kit uploads usage logs to Google
// through Firebase datatransport. Excluding these groups from the app keeps
// every build free of them; the dev launcher's QR button then stops working,
// so connect to Metro by URL or adb reverse instead.
const MARKER = '// satsigner: without Google Play services'
const EXCLUDED_GROUPS = [
  'com.google.android.datatransport',
  'com.google.android.gms',
  'com.google.firebase',
  'com.google.mlkit'
]

const EXCLUSION_BLOCK = [
  MARKER,
  'configurations.configureEach {',
  ...EXCLUDED_GROUPS.map((group) => `  exclude group: '${group}'`),
  '}'
].join('\n')

function withoutGooglePlayServices(config) {
  return withAppBuildGradle(config, (gradleConfig) => {
    if (gradleConfig.modResults.contents.includes(MARKER)) {
      return gradleConfig
    }
    gradleConfig.modResults.contents += `\n${EXCLUSION_BLOCK}\n`
    return gradleConfig
  })
}

module.exports = withoutGooglePlayServices
