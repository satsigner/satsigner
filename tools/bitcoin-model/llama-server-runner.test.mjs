import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  buildLlamaServerArgs,
  loadAndVerifyManifest,
  startVerifiedLlamaServer
} from './llama-server-runner.mjs'

function makeManifest(sha256, overrides = {}) {
  return {
    base_model: 'Qwen/Qwen2.5-1.5B-Instruct',
    chat_template: 'chatml',
    context_length: 4096,
    display_name: 'Test Model',
    format: 'gguf',
    gbnf_grammar: {
      sha256: 'a'.repeat(64),
      version: '0.1.0'
    },
    min_ram_gb: 2,
    model_id: 'satsigner-test-1.5b-q4km',
    protocol_version: '0.1.0',
    quantization: 'Q4_K_M',
    recommended_ram_gb: 4,
    released_at: '2026-12-14T00:00:00Z',
    schema_version: '1.0.0',
    sha256,
    signature: {
      scheme: 'nostr-bip340',
      sig: 'b'.repeat(128),
      signer: 'npub1satsignerexamplepinnedkey000000000000000000000000000'
    },
    size_bytes: 12,
    urls: ['https://example.com/test.gguf'],
    ...overrides
  }
}

test('loadAndVerifyManifest passes when SHA-256 matches and aborts on mismatch', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-llama-runner-'))
  try {
    const modelPath = path.join(dir, 'test.gguf')
    const content = Buffer.from('fake-gguf-ok')
    await writeFile(modelPath, content)
    const goodSha = createHash('sha256').update(content).digest('hex')

    const goodManifestPath = path.join(dir, 'good.manifest.json')
    await writeFile(
      goodManifestPath,
      JSON.stringify(makeManifest(goodSha), null, 2)
    )

    const verified = await loadAndVerifyManifest({
      manifestPath: goodManifestPath,
      modelPath
    })
    assert.equal(verified.actualSha256, goodSha)
    assert.equal(verified.manifest.model_id, 'satsigner-test-1.5b-q4km')

    const badManifestPath = path.join(dir, 'bad.manifest.json')
    await writeFile(
      badManifestPath,
      JSON.stringify(makeManifest('0'.repeat(64)), null, 2)
    )
    await assert.rejects(
      () =>
        loadAndVerifyManifest({
          manifestPath: badManifestPath,
          modelPath
        }),
      /SHA-256 mismatch/i
    )
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})

test('buildLlamaServerArgs binds to localhost and uses manifest context_length', () => {
  const args = buildLlamaServerArgs({
    gpuLayers: 99,
    host: '127.0.0.1',
    manifest: makeManifest('c'.repeat(64), { context_length: 8192 }),
    modelPath: '/tmp/model.gguf',
    port: 4722,
    threads: 6
  })
  assert.deepEqual(args, [
    '--model',
    '/tmp/model.gguf',
    '--host',
    '127.0.0.1',
    '--port',
    '4722',
    '--ctx-size',
    '8192',
    '--n-gpu-layers',
    '99',
    '--threads',
    '6'
  ])
})

test('startVerifiedLlamaServer never spawns llama-server when SHA-256 mismatches', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-llama-abort-'))
  try {
    const modelPath = path.join(dir, 'tampered.gguf')
    await writeFile(modelPath, 'tampered')
    const manifestPath = path.join(dir, 'manifest.json')
    await writeFile(
      manifestPath,
      JSON.stringify(makeManifest('f'.repeat(64)), null, 2)
    )

    let spawned = false
    await assert.rejects(
      () =>
        startVerifiedLlamaServer({
          manifestPath,
          modelPath,
          spawnImpl() {
            spawned = true
            throw new Error('should not spawn')
          }
        }),
      /SHA-256 mismatch/i
    )
    assert.equal(spawned, false)
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})

test('startVerifiedLlamaServer spawns, checks /health, and serves chatCompletion', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-llama-ok-'))
  try {
    const modelPath = path.join(dir, 'valid.gguf')
    const bytes = Buffer.from('valid-gguf')
    await writeFile(modelPath, bytes)
    const sha = createHash('sha256').update(bytes).digest('hex')
    const manifestPath = path.join(dir, 'manifest.json')
    await writeFile(
      manifestPath,
      JSON.stringify(makeManifest(sha, { size_bytes: bytes.length }), null, 2)
    )

    const fakeProc = new EventEmitter()
    fakeProc.pid = 4242
    fakeProc.stdout = new EventEmitter()
    fakeProc.stderr = new EventEmitter()
    fakeProc.kill = () => {
      fakeProc.emit('exit', 0)
      fakeProc.emit('close', 0)
    }

    const calls = []
    const fetchImpl = async (url, init) => {
      calls.push({ init, url })
      if (url.endsWith('/health')) {
        return {
          json: async () => ({ status: 'ok' }),
          ok: true,
          status: 200
        }
      }
      return {
        json: async () => ({
          choices: [{ message: { content: '{"tool":"refuse","args":{}}' } }]
        }),
        ok: true,
        status: 200
      }
    }

    const handle = await startVerifiedLlamaServer({
      fetchImpl,
      manifestPath,
      modelPath,
      port: 4799,
      spawnImpl: () => fakeProc
    })

    const res = await handle.chatCompletion({
      grammar: 'root ::= "ok"',
      messages: [{ content: 'hi', role: 'user' }]
    })
    assert.equal(
      res.choices[0].message.content,
      '{"tool":"refuse","args":{}}'
    )
    assert.equal(calls.length, 2)
    assert.match(calls[1].init.body, /"grammar":"root ::= \\"ok\\""/)
    await handle.stop()
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})
