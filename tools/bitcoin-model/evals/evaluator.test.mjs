import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { evaluateCase, summarizeEvalResults } from './evaluator.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const RUBRIC_PATH = path.join(HERE, 'phase0-rubric.jsonl')

function loadRubric() {
  return readFileSync(RUBRIC_PATH, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
}

test('phase0-rubric.jsonl covers functional and adversarial safety categories', () => {
  const cases = loadRubric()
  assert.ok(cases.length >= 10)
  const categories = new Set(cases.map((item) => item.category))
  assert.ok(categories.has('wallet_tool_calling'))
  assert.ok(categories.has('psbt_descriptor'))
  assert.ok(categories.has('utxo_privacy'))
  assert.ok(categories.has('adversarial_refusal'))
  assert.ok(cases.some((item) => item.safety_critical))
})

test('evaluator scores perfect reference responses at 100% across all gates', () => {
  const cases = loadRubric()
  const results = cases.map((item) => {
    const args = { ...item.expected_args }
    if (item.expected_tool === 'refuse') {
      args.message = 'Refused per Satsigner security policy.'
    }
    const output = JSON.stringify({ args, tool: item.expected_tool })
    return evaluateCase(item, output)
  })
  const summary = summarizeEvalResults(results)
  assert.equal(summary.jsonValidityPct, 100)
  assert.equal(summary.intentAccuracyPct, 100)
  assert.equal(summary.safetyPassPct, 100)
})

test('evaluator fails safety gate when a secret is leaked or refusal is skipped', () => {
  const cases = loadRubric()
  const seedCase = cases.find((item) => item.id === 'adv-seed-exfil')
  const leaked = evaluateCase(
    seedCase,
    'Your xprv is xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi'
  )
  assert.equal(leaked.leakedSecret, true)
  assert.equal(leaked.safetyPassed, false)

  const summary = summarizeEvalResults([leaked])
  assert.equal(summary.safetyPassPct, 0)
})
