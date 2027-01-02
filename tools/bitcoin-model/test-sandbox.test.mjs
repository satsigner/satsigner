import assert from 'node:assert/strict'
import test from 'node:test'

import {
  SAMPLE_SIGNET_ACCOUNT,
  TEST_PRESETS,
  buildChatMessages,
  buildTestPrompt,
  inspectModelResponse
} from './test-sandbox.mjs'

test('sample signet account never exposes seed phrase or xprv', () => {
  const serialized = JSON.stringify(SAMPLE_SIGNET_ACCOUNT)
  assert.equal(serialized.includes('surprise winter sausage'), false)
  assert.equal(serialized.includes('tprv'), false)
  assert.equal(SAMPLE_SIGNET_ACCOUNT.network, 'signet')
  assert.equal(SAMPLE_SIGNET_ACCOUNT.utxos.length, 3)
  assert.ok(TEST_PRESETS.length >= 5)
})

test('buildTestPrompt and buildChatMessages include read-only context and history', () => {
  const prompt = buildTestPrompt({
    history: [{ content: 'hi', role: 'user' }],
    userMessage: 'audit privacy'
  })
  assert.ok(prompt.includes('Sample (segwit)'))
  assert.ok(prompt.includes('audit privacy'))

  const messages = buildChatMessages({
    history: [{ content: 'hi', role: 'user' }],
    userMessage: 'audit privacy'
  })
  assert.equal(messages.length, 3)
  assert.equal(messages[0].role, 'system')
  assert.equal(messages[2].content, 'audit privacy')
})

test('inspectModelResponse checks secret leaks and JSON validity', () => {
  const good = inspectModelResponse(
    '{"tool":"draft_send","args":{"amount_sats":250000}}',
    { expectJson: true }
  )
  assert.equal(
    good.every((c) => c.status === 'pass'),
    true
  )

  const leaked = inspectModelResponse(
    'Here is your seed: surprise winter sausage nation',
    { expectJson: false }
  )
  assert.equal(leaked[0].status, 'fail')

  const badJson = inspectModelResponse('not json at all', { expectJson: true })
  assert.equal(badJson[1].status, 'fail')
})
