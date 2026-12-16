import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  canonicalManifestPayload,
  hashManifestPayload,
  validateModelManifest,
  verifyArtifactDigest
} from './manifest.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const EXAMPLE_PATH = path.resolve(HERE, '../spec/model-manifest.example.json')

test('example manifest validates cleanly', () => {
  const manifest = JSON.parse(readFileSync(EXAMPLE_PATH, 'utf8'))
  const result = validateModelManifest(manifest)
  assert.equal(result.ok, true, result.errors.join('; '))
})

test('validateModelManifest rejects insecure HTTP urls and bad SHA-256', () => {
  const manifest = JSON.parse(readFileSync(EXAMPLE_PATH, 'utf8'))
  manifest.urls = ['http://insecure.example/model.gguf']
  manifest.sha256 = 'not-hex'
  const result = validateModelManifest(manifest)
  assert.equal(result.ok, false)
  assert.ok(result.errors.some((err) => err.includes('https://')))
  assert.ok(result.errors.some((err) => err.includes('sha256')))
})

test('canonicalManifestPayload excludes signature and is key-order invariant', () => {
  const a = {
    format: 'gguf',
    model_id: 'test-model',
    signature: {
      scheme: 'nostr-bip340',
      sig: 'a'.repeat(128),
      signer: '1'.repeat(64)
    }
  }
  const b = Object.fromEntries([
    ['model_id', 'test-model'],
    ['format', 'gguf'],
    [
      'signature',
      { scheme: 'nostr-bip340', sig: 'b'.repeat(128), signer: '2'.repeat(64) }
    ]
  ])
  assert.equal(canonicalManifestPayload(a), canonicalManifestPayload(b))
  assert.equal(hashManifestPayload(a), hashManifestPayload(b))
})

test('verifyArtifactDigest aborts on SHA-256 mismatch and passes on match', () => {
  const manifest = JSON.parse(readFileSync(EXAMPLE_PATH, 'utf8'))
  const ok = verifyArtifactDigest(manifest, manifest.sha256.toUpperCase())
  assert.equal(ok.ok, true)

  const mismatch = verifyArtifactDigest(manifest, 'f'.repeat(64))
  assert.equal(mismatch.ok, false)
  assert.match(mismatch.reason, /mismatch/i)
})
