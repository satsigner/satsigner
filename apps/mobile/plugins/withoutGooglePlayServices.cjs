const { withAppBuildGradle } = require('expo/config-plugins')

// expo-dev-client ships Google's code scanner (Play services + ML Kit) in
// debug builds for its "scan QR" button. ML Kit uploads usage logs to Google
// through Firebase datatransport. Debug builds drop these groups, so tapping
// that button crashes the dev app; connect to Metro by URL or adb reverse.
// Release builds fail instead of dropping them: a library that needs Play
// services would otherwise crash at runtime. Only resolvable configurations
// get the exclusion: one on `implementation` would reach release silently.
const MARKER = '// satsigner: without Google Play services'
const GOOGLE_SERVICE_GROUPS = [
  'com.google.android.datatransport',
  'com.google.android.gms',
  'com.google.firebase',
  'com.google.mlkit'
]

const GUARD_BLOCK = `${MARKER}
def googleServiceGroups = [${GOOGLE_SERVICE_GROUPS.map((group) => `'${group}'`).join(', ')}]
configurations.configureEach { configuration ->
  if (!configuration.canBeResolved) {
    return
  }
  if (!configuration.name.startsWith('release')) {
    googleServiceGroups.each { group -> configuration.exclude(group: group) }
    return
  }
  configuration.resolutionStrategy.eachDependency { details ->
    if (googleServiceGroups.contains(details.requested.group)) {
      throw new GradleException("\${details.requested} must not ship in release builds")
    }
  }
}
`

function addGoogleServicesGuard(buildGradle) {
  if (buildGradle.includes(MARKER)) {
    return buildGradle
  }
  return `${buildGradle}\n${GUARD_BLOCK}`
}

function withoutGooglePlayServices(config) {
  return withAppBuildGradle(config, (gradleConfig) => {
    gradleConfig.modResults.contents = addGoogleServicesGuard(
      gradleConfig.modResults.contents
    )
    return gradleConfig
  })
}

module.exports = withoutGooglePlayServices
module.exports.addGoogleServicesGuard = addGoogleServicesGuard
module.exports.GOOGLE_SERVICE_GROUPS = GOOGLE_SERVICE_GROUPS
