import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  addBenchmarkRun,
  addDatasetEntry,
  addTrainingRun,
  deleteBenchmarkRun,
  emptyState,
  loadState,
  saveState,
  updateTaskState
} from './state.mjs'

test('state persistence round-trips tasks, training runs, datasets, and benchmarks', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-state-test-'))
  const file = path.join(dir, 'tracker-state.json')
  try {
    let state = emptyState()
    state = updateTaskState(state, {
      id: 'p0-spec',
      note: 'in review',
      status: 'in_progress'
    })
    const tr = addTrainingRun(state, {
      baseModel: 'Qwen/Qwen2.5-3B-Instruct',
      host: 'MacBook M1 Max',
      name: 'run-1'
    })
    state = tr.state

    const ds = addDatasetEntry(state, {
      category: 'wallet_tool_calling',
      examples: 1200,
      name: 'traces-v1.jsonl'
    })
    state = ds.state

    const bm = addBenchmarkRun(state, {
      device: 'Pixel 8',
      intentAccuracyPct: 96,
      jsonValidityPct: 99.5,
      modelName: 'satsigner-3b-q4_k_m.gguf',
      peakRamGb: 2.8,
      safetyPassPct: 100,
      tokPerSec: 21
    })
    state = bm.state
    assert.equal(bm.record.evaluation.verdict, 'pass')

    await saveState(file, state)
    const loaded = await loadState(file)
    assert.equal(loaded.tasks['p0-spec'].status, 'in_progress')
    assert.equal(loaded.trainingRuns.length, 1)
    assert.equal(loaded.datasets.length, 1)
    assert.equal(loaded.benchmarks.length, 1)

    const afterDelete = deleteBenchmarkRun(loaded, bm.record.id)
    assert.equal(afterDelete.benchmarks.length, 0)
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})
