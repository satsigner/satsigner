import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { buildExpoEnv, EXPO_PRIVACY_ENV } from '../constants/expoEnv.cjs'

const EXPO_WRAPPER = fileURLToPath(new URL('./expo.mjs', import.meta.url))

function runWrapper(args) {
  return spawnSync(process.execPath, [EXPO_WRAPPER, ...args], {
    encoding: 'utf8'
  })
}

test('passes success exit code through', () => {
  const result = runWrapper(['--version'])
  assert.equal(result.status, 0)
  assert.match(result.stdout, /^\d+\.\d+\.\d+/)
})

test('passes failure exit code through', () => {
  const result = runWrapper(['not-an-expo-command'])
  assert.equal(result.status, 1)
})

test('applies privacy defaults to empty env', () => {
  assert.deepEqual(buildExpoEnv({}), EXPO_PRIVACY_ENV)
})

test('keeps shell value over privacy default', () => {
  const env = buildExpoEnv({ EXPO_OFFLINE: '0', PATH: '/bin' })
  assert.equal(env.EXPO_OFFLINE, '0')
  assert.equal(env.EXPO_NO_TELEMETRY, '1')
  assert.equal(env.PATH, '/bin')
})
