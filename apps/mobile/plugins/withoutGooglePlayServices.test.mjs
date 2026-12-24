import assert from 'node:assert/strict'
import test from 'node:test'

import plugin from './withoutGooglePlayServices.cjs'

const { addGoogleServicesGuard, GOOGLE_SERVICE_GROUPS } = plugin

const BUILD_GRADLE = "apply plugin: 'com.android.application'\n"

test('appends guard after existing build script', () => {
  const result = addGoogleServicesGuard(BUILD_GRADLE)
  assert.ok(result.startsWith(BUILD_GRADLE))
  assert.match(result, /satsigner: without Google Play services/)
})

test('writes every Google service group in guard', () => {
  const result = addGoogleServicesGuard(BUILD_GRADLE)
  for (const group of GOOGLE_SERVICE_GROUPS) {
    assert.ok(result.includes(`'${group}'`), group)
  }
})

test('writes exclusion for debug classpaths only', () => {
  const result = addGoogleServicesGuard(BUILD_GRADLE)
  assert.match(
    result,
    /if \(configuration\.name\.startsWith\('debug'\) && configuration\.name\.endsWith\('Classpath'\)\)/
  )
})

test('writes release failure on Google service dependency', () => {
  const result = addGoogleServicesGuard(BUILD_GRADLE)
  assert.match(result, /must not ship in release builds/)
})

test('writes release failure on inherited exclusion', () => {
  const result = addGoogleServicesGuard(BUILD_GRADLE)
  assert.match(result, /configuration\.hierarchy\.find/)
  assert.match(result, /inherits Google service exclusions from/)
})

test('skips guard already present', () => {
  const once = addGoogleServicesGuard(BUILD_GRADLE)
  assert.equal(addGoogleServicesGuard(once), once)
})
