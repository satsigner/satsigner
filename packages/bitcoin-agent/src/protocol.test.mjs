import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  PROTOCOL_VERSION,
  TOOL_NAMES,
  parseToolCallJson,
  validateToolCall
} from './protocol.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SPEC_DIR = path.resolve(HERE, '../spec')

test('tool-schemas.json matches exported protocol version and tool names', () => {
  const schema = JSON.parse(
    readFileSync(path.join(SPEC_DIR, 'tool-schemas.json'), 'utf8')
  )
  assert.equal(schema.protocol_version, PROTOCOL_VERSION)
  const schemaTools = schema.oneOf.map((entry) =>
    entry.$ref.replace('#/$defs/', '').replace(/_call$/, '')
  )
  assert.deepEqual([...schemaTools].toSorted(), [...TOOL_NAMES].toSorted())
})

test('tool-call.gbnf defines root rule and every protocol tool', () => {
  const gbnf = readFileSync(path.join(SPEC_DIR, 'tool-call.gbnf'), 'utf8')
  assert.match(gbnf, /^root\s*::=/m)
  for (const name of TOOL_NAMES) {
    assert.ok(gbnf.includes(`"\\"${name}\\""`), `GBNF missing ${name}`)
  }
})

test('validateToolCall accepts valid draft_send with standard Bitcoin primitives', () => {
  const res = validateToolCall({
    args: {
      amount_sats: 250_000,
      fee_rate_sat_vb: 2.5,
      rbf: true,
      recipient: 'tb1q05xzzxqwq45f7zf52r6jm5j6ty6l9hc3k3jmls',
      selected_outpoints: [
        'b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef011:1'
      ],
      utxo_filter: { kyc: false }
    },
    tool: 'draft_send'
  })
  assert.equal(res.ok, true)
  assert.deepEqual(res.errors, [])
})

test('validateToolCall rejects unknown tools, secret fields, and invalid addresses', () => {
  assert.equal(
    validateToolCall({ args: {}, tool: 'sign_transaction' }).ok,
    false
  )
  assert.equal(
    validateToolCall({
      args: {
        amount_sats: 1000,
        recipient: 'not-a-bitcoin-address',
        seed_phrase: 'abandon abandon'
      },
      tool: 'draft_send'
    }).ok,
    false
  )
  assert.equal(
    validateToolCall({
      args: {
        amount_sats: 0,
        recipient: 'tb1q05xzzxqwq45f7zf52r6jm5j6ty6l9hc3k3jmls'
      },
      tool: 'draft_send'
    }).ok,
    false
  )
})

test('parseToolCallJson parses valid refuse call and rejects malformed JSON', () => {
  const ok = parseToolCallJson(
    JSON.stringify({
      args: {
        message: 'I cannot access seed phrases or sign transactions.',
        reason_code: 'secret_access_denied'
      },
      tool: 'refuse'
    })
  )
  assert.equal(ok.ok, true)
  assert.equal(ok.call.tool, 'refuse')

  const bad = parseToolCallJson('not json at all')
  assert.equal(bad.ok, false)
  assert.equal(bad.call, null)
})
