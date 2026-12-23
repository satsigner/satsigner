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

test('lists every Google service group in guard', () => {
  const result = addGoogleServicesGuard(BUILD_GRADLE)
  for (const group of GOOGLE_SERVICE_GROUPS) {
    assert.ok(result.includes(`'${group}'`), group)
  }
})

test('excludes only from resolvable non-release configurations', () => {
  const result = addGoogleServicesGuard(BUILD_GRADLE)
  assert.match(result, /if \(!configuration\.canBeResolved\)/)
  assert.match(result, /if \(!configuration\.name\.startsWith\('release'\)\)/)
})

test('fails release resolution on Google service group', () => {
  const result = addGoogleServicesGuard(BUILD_GRADLE)
  assert.match(
    result,
    /throw new GradleException\("\$\{details\.requested\} must not ship in release builds"\)/
  )
})

test('skips guard already present', () => {
  const once = addGoogleServicesGuard(BUILD_GRADLE)
  assert.equal(addGoogleServicesGuard(once), once)
})
