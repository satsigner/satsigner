const { withAppBuildGradle } = require('expo/config-plugins')

// expo-dev-client ships Google's code scanner (Play services + ML Kit) in
// debug builds for its "scan QR" button. ML Kit uploads usage logs to Google
// through Firebase datatransport. Debug builds drop these groups, so tapping
// that button crashes the dev app; connect to Metro by URL or adb reverse.
// Release builds fail instead of dropping them: a library that needs Play
// services would otherwise crash at runtime. Debug classpaths get the
// exclusion; a release configuration that inherits one fails too, since an
// exclusion hides the dependency from the release check. Names match the
// debug/release build types; product flavors would need their prefixes here.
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
  if (configuration.name.startsWith('release')) {
    configuration.incoming.beforeResolve {
      def leak = configuration.hierarchy.find { parent ->
        parent.excludeRules.any { rule -> googleServiceGroups.contains(rule.group) }
      }
      if (leak) {
        throw new GradleException("\${configuration.name} inherits Google service exclusions from \${leak.name}")
      }
    }
    configuration.resolutionStrategy.eachDependency { details ->
      if (googleServiceGroups.contains(details.requested.group)) {
        throw new GradleException("\${details.requested} must not ship in release builds")
      }
    }
    return
  }
  if (configuration.name.startsWith('debug') && configuration.name.endsWith('Classpath')) {
    googleServiceGroups.each { group -> configuration.exclude(group: group) }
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
