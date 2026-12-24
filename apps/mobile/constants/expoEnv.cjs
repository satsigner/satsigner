// Expo CLI defaults for every app script: no usage events and no calls to
// expo.dev (dependency version check, development session ping, account
// lookup). A value already set in the shell wins.
const EXPO_PRIVACY_ENV = {
  EXPO_NO_TELEMETRY: '1',
  EXPO_OFFLINE: '1'
}

function buildExpoEnv(processEnv) {
  return { ...EXPO_PRIVACY_ENV, ...processEnv }
}

module.exports = { EXPO_PRIVACY_ENV, buildExpoEnv }
