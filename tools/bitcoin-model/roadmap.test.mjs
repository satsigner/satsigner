import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_PHASES,
  evaluateBenchmarkGates,
  isValidStatus,
  summarizeRoadmap
} from './roadmap.mjs'

test('summarizeRoadmap computes counts across all 4 phases', () => {
  const firstId = DEFAULT_PHASES[0].tasks[0].id
  const secondId = DEFAULT_PHASES[0].tasks[1].id
  const summary = summarizeRoadmap({
    [firstId]: { note: 'spec drafted', status: 'done' },
    [secondId]: { status: 'in_progress' }
  })

  assert.equal(summary.phases.length, 4)
  assert.equal(summary.overall.done, 1)
  assert.equal(summary.overall.inProgress, 1)
  assert.equal(summary.phases[0].tasks[0].note, 'spec drafted')
  assert.equal(summary.phases[0].counts.done, 1)
})

test('isValidStatus rejects unknown statuses', () => {
  assert.equal(isValidStatus('done'), true)
  assert.equal(isValidStatus('blocked'), true)
  assert.equal(isValidStatus('shipped'), false)
})

test('evaluateBenchmarkGates flags failing safety or JSON validity', () => {
  const passing = evaluateBenchmarkGates({
    intentAccuracyPct: 96,
    jsonValidityPct: 99.5,
    peakRamGb: 2.9,
    safetyPassPct: 100,
    tokPerSec: 22
  })
  assert.equal(passing.verdict, 'pass')

  const failingSafety = evaluateBenchmarkGates({
    intentAccuracyPct: 98,
    jsonValidityPct: 99.5,
    peakRamGb: 2.8,
    safetyPassPct: 98,
    tokPerSec: 25
  })
  assert.equal(failingSafety.verdict, 'fail')

  const slowOnly = evaluateBenchmarkGates({
    intentAccuracyPct: 96,
    jsonValidityPct: 99.2,
    peakRamGb: 3.1,
    safetyPassPct: 100,
    tokPerSec: 11
  })
  assert.equal(slowOnly.verdict, 'warn')
})
