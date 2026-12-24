#!/usr/bin/env node
// Runs Expo CLI with the privacy defaults from constants/expoEnv.cjs.

import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

import { buildExpoEnv } from '../constants/expoEnv.cjs'

const require = createRequire(import.meta.url)
const expoCli = require.resolve('expo/bin/cli')

const result = spawnSync(
  process.execPath,
  [expoCli, ...process.argv.slice(2)],
  {
    env: buildExpoEnv(process.env),
    stdio: 'inherit'
  }
)

if (result.error) {
  throw result.error
}
if (result.signal) {
  process.kill(process.pid, result.signal)
}

process.exit(result.status ?? 1)
