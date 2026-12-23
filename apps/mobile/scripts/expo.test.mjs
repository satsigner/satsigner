import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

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
  assert.notEqual(result.status, 0)
})
