import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  classifyDatasetCategory,
  ensureWorkspaceLayout,
  formatBytes,
  inferQuantization,
  scanDatasets,
  scanModelDirectory,
  sha256File
} from './registry.mjs'

test('formatBytes and inferQuantization format human-readable metadata', () => {
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(2 * 1024 * 1024 * 1024), '2.00 GB')
  assert.equal(inferQuantization('qwen2.5-3b-instruct-q4_k_m.gguf'), 'Q4_K_M')
  assert.equal(inferQuantization('model-IQ3_M.gguf'), 'IQ3_M')
})

test('classifyDatasetCategory maps filenames to PR #837 categories', () => {
  assert.equal(
    classifyDatasetCategory('wallet-tool-traces.jsonl'),
    'wallet_tool_calling'
  )
  assert.equal(classifyDatasetCategory('psbt-explain.jsonl'), 'psbt_descriptor')
  assert.equal(classifyDatasetCategory('utxo-privacy.jsonl'), 'utxo_privacy')
  assert.equal(
    classifyDatasetCategory('chain-analysis.jsonl'),
    'chain_analysis'
  )
  assert.equal(
    classifyDatasetCategory('memo-injection-refusal.jsonl'),
    'adversarial_refusal'
  )
  assert.equal(classifyDatasetCategory('bip329-qa.jsonl'), 'bitcoin_qa')
})

test('workspace scan discovers models, datasets, and computes sha256', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-model-test-'))
  try {
    await ensureWorkspaceLayout(dir)
    const ggufPath = path.join(dir, 'models', 'quantized', 'test-q4_k_m.gguf')
    await writeFile(ggufPath, 'dummy-gguf-bytes', 'utf8')
    await writeFile(
      path.join(dir, 'datasets', 'training', 'wallet-tool-v1.jsonl'),
      '{"a":1}\n{"a":2}\n\n',
      'utf8'
    )

    const models = await scanModelDirectory(dir)
    assert.equal(models.length, 1)
    assert.equal(models[0].stage, 'quantized')
    assert.equal(models[0].quantization, 'Q4_K_M')

    const datasets = await scanDatasets(dir)
    assert.equal(datasets.files.length, 1)
    assert.equal(datasets.files[0].examples, 2)
    assert.equal(datasets.totalTrainingExamples, 2)

    const hash = await sha256File(ggufPath)
    assert.equal(hash.length, 64)
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})
