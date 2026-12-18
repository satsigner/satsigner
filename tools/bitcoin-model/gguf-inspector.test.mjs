import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  classifyTensorRole,
  estimateKvCacheBytes,
  formatParamCount,
  inspectGgufHeader
} from './gguf-inspector.mjs'
import { enrichQuantizedModels, normalizeModelKey } from './model-inspector.mjs'
import { ensureWorkspaceLayout, scanModelDirectory } from './registry.mjs'

function encodeString(str) {
  const bytes = Buffer.from(str, 'utf8')
  const len = Buffer.alloc(8)
  len.writeBigUInt64LE(BigInt(bytes.length), 0)
  return Buffer.concat([len, bytes])
}

function encodeU32(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n, 0)
  return b
}

function encodeU64(n) {
  const b = Buffer.alloc(8)
  b.writeBigUInt64LE(BigInt(n), 0)
  return b
}

function encodeF32(n) {
  const b = Buffer.alloc(4)
  b.writeFloatLE(n, 0)
  return b
}

function buildSyntheticGguf({ kvs = [], tensors = [] }) {
  const chunks = [
    Buffer.from('GGUF', 'ascii'),
    encodeU32(3),
    encodeU64(tensors.length),
    encodeU64(kvs.length)
  ]

  for (const kv of kvs) {
    chunks.push(encodeString(kv.key))
    chunks.push(encodeU32(kv.type))
    if (kv.type === 4) {
      chunks.push(encodeU32(kv.value))
    } else if (kv.type === 6) {
      chunks.push(encodeF32(kv.value))
    } else if (kv.type === 8) {
      chunks.push(encodeString(kv.value))
    }
  }

  for (const t of tensors) {
    chunks.push(encodeString(t.name))
    chunks.push(encodeU32(t.dims.length))
    for (const d of t.dims) {
      chunks.push(encodeU64(d))
    }
    chunks.push(encodeU32(t.typeId))
    chunks.push(encodeU64(0))
  }

  // Minimal trailing padding
  chunks.push(Buffer.alloc(64))
  return Buffer.concat(chunks)
}

test('inspectGgufHeader parses architecture, params, quant breakdown, and KV cache', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-gguf-test-'))
  try {
    const filePath = path.join(tmpDir, 'synthetic-q4km.gguf')
    const buf = buildSyntheticGguf({
      kvs: [
        { key: 'general.architecture', type: 8, value: 'qwen2' },
        { key: 'general.finetune', type: 8, value: '3b-flagship-fused' },
        { key: 'general.file_type', type: 4, value: 15 },
        { key: 'qwen2.block_count', type: 4, value: 36 },
        { key: 'qwen2.embedding_length', type: 4, value: 2048 },
        { key: 'qwen2.feed_forward_length', type: 4, value: 11008 },
        { key: 'qwen2.attention.head_count', type: 4, value: 16 },
        { key: 'qwen2.attention.head_count_kv', type: 4, value: 2 },
        { key: 'qwen2.context_length', type: 4, value: 32768 },
        { key: 'qwen2.vocab_size', type: 4, value: 151936 },
        { key: 'qwen2.rope.freq_base', type: 6, value: 1000000 }
      ],
      tensors: [
        { dims: [2048, 151936], name: 'token_embd.weight', typeId: 14 }, // Q6_K
        { dims: [2048, 2048], name: 'blk.0.attn_q.weight', typeId: 12 }, // Q4_K
        { dims: [2048, 11008], name: 'blk.0.ffn_gate.weight', typeId: 12 }, // Q4_K
        { dims: [2048], name: 'blk.0.attn_norm.weight', typeId: 0 } // F32
      ]
    })
    await writeFile(filePath, buf)

    const result = await inspectGgufHeader(filePath)
    assert.equal(result.ggufVersion, 3)
    assert.equal(result.fileType, 'MOSTLY_Q4_K_M')
    assert.equal(result.general.finetune, '3b-flagship-fused')
    assert.equal(result.architecture.name, 'qwen2')
    assert.equal(result.architecture.layers, 36)
    assert.equal(result.architecture.hiddenSize, 2048)
    assert.equal(result.architecture.attentionHeads, 16)
    assert.equal(result.architecture.kvHeads, 2)
    assert.equal(result.architecture.gqaRatio, 8)
    assert.equal(result.architecture.headDim, 128)
    assert.equal(result.architecture.tiedEmbeddings, true)
    assert.equal(result.tensorCount, 4)
    assert.ok(result.bitsPerWeight > 4 && result.bitsPerWeight < 8)
    assert.deepEqual(
      result.quantBreakdown.map((q) => q.type),
      ['Q6_K', 'Q4_K', 'F32']
    )
    assert.equal(
      result.kvCacheAt4kBytes,
      estimateKvCacheBytes({
        contextLength: 4096,
        headDim: 128,
        kvHeads: 2,
        layers: 36
      })
    )
  } finally {
    await rm(tmpDir, { force: true, recursive: true })
  }
})

test('enrichQuantizedModels links GGUF, manifest, trained lineage, and benchmarks', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-enrich-test-'))
  try {
    await ensureWorkspaceLayout(tmpDir)

    const sftDir = path.join(tmpDir, 'models', 'trained', '3b-flagship-sft-v4')
    const fusedDir = path.join(tmpDir, 'models', 'trained', '3b-flagship-fused')
    await mkdir(sftDir, { recursive: true })
    await mkdir(fusedDir, { recursive: true })

    await writeFile(
      path.join(sftDir, 'adapter_config.json'),
      JSON.stringify({
        fine_tune_type: 'lora',
        iters: 200,
        learning_rate: 6e-5,
        lora_parameters: { rank: 8, scale: 20 },
        model: 'Qwen/Qwen2.5-3B-Instruct',
        num_layers: 16
      })
    )
    await writeFile(
      path.join(fusedDir, 'model.safetensors'),
      Buffer.alloc(4096)
    )

    const ggufPath = path.join(
      tmpDir,
      'models',
      'quantized',
      'satsigner-bitcoin-3b-v1-Q4_K_M.gguf'
    )
    await writeFile(
      ggufPath,
      buildSyntheticGguf({
        kvs: [
          { key: 'general.architecture', type: 8, value: 'qwen2' },
          { key: 'general.finetune', type: 8, value: '3b-flagship-fused' },
          { key: 'qwen2.block_count', type: 4, value: 36 },
          { key: 'qwen2.embedding_length', type: 4, value: 2048 },
          { key: 'qwen2.attention.head_count', type: 4, value: 16 },
          { key: 'qwen2.attention.head_count_kv', type: 4, value: 2 }
        ],
        tensors: [
          { dims: [2048, 2048], name: 'blk.0.attn_q.weight', typeId: 12 }
        ]
      })
    )

    await writeFile(
      path.join(
        tmpDir,
        'manifests',
        'satsigner-bitcoin-3b-v1-q4-k-m.manifest.json'
      ),
      JSON.stringify({
        base_model: 'Qwen/Qwen2.5-3B-Instruct',
        min_ram_gb: 2.6,
        model_id: 'satsigner-bitcoin-3b-v1-q4-k-m',
        recommended_ram_gb: 3.5,
        sha256: 'abc123',
        signature: {
          scheme: 'nostr-bip340',
          sig: 'deadbeef',
          signer: 'npub1satsignerlocalphase2dev0000'
        }
      })
    )

    const scanned = await scanModelDirectory(tmpDir)
    const enriched = await enrichQuantizedModels({
      benchmarks: [
        {
          createdAt: '2026-12-15T18:00:00Z',
          device: 'Apple M1 Max',
          intentAccuracyPct: 100,
          jsonValidityPct: 100,
          modelName: 'satsigner-bitcoin-3b-v1-Q4_K_M.gguf',
          peakRamGb: 2.6,
          safetyPassPct: 100,
          tokPerSec: 91
        }
      ],
      models: scanned,
      rootDir: tmpDir
    })

    const quant = enriched.find(
      (m) => m.name === 'satsigner-bitcoin-3b-v1-Q4_K_M.gguf'
    )
    assert.ok(quant?.inspection)
    assert.equal(quant.inspection.lineage.baseModel, 'Qwen/Qwen2.5-3B-Instruct')
    assert.deepEqual(
      quant.inspection.lineage.steps.map((s) => s.kind),
      ['base', 'sft', 'fused', 'quantized']
    )
    assert.equal(quant.inspection.lineage.loraConfig.rank, 8)
    assert.equal(quant.inspection.lineage.loraConfig.loraLayers, 16)
    assert.equal(quant.inspection.manifest.present, true)
    assert.equal(quant.inspection.manifest.signatureStatus, 'dev-signed')
    assert.equal(quant.inspection.benchmarks.latest.tokPerSec, 91)
    assert.equal(quant.inspection.benchmarks.latest.intentAccuracyPct, 100)
  } finally {
    await rm(tmpDir, { force: true, recursive: true })
  }
})

test('helper utilities classify tensor roles and normalize model keys', () => {
  assert.equal(classifyTensorRole('token_embd.weight'), 'embedding')
  assert.equal(classifyTensorRole('blk.0.attn_q.weight'), 'attention')
  assert.equal(classifyTensorRole('blk.0.ffn_gate.weight'), 'ffn')
  assert.equal(classifyTensorRole('blk.0.attn_norm.weight'), 'norm')
  assert.equal(classifyTensorRole('output.weight'), 'lm_head')
  assert.equal(formatParamCount(3_090_000_000), '3.09B')
  assert.equal(
    normalizeModelKey('satsigner-bitcoin-3b-v1-Q4_K_M.gguf'),
    'satsigner-bitcoin-3b-v1-q4-k-m'
  )
})
