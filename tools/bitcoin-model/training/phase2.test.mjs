import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { SYSTEM_PROMPT } from '../test-sandbox.mjs'
import {
  allocateCategoryCounts,
  generateDpoPairs,
  generateSyntheticCorpus,
  writeCorpusToDir
} from './corpus-generator.mjs'
import { DOMAIN_KNOWLEDGE_QA, KNOWLEDGE_DOMAINS } from './domain-knowledge.mjs'
import {
  compareBaseVsFinetuned,
  evaluateModelResponses,
  loadRubricFile
} from './gate-check.mjs'
import {
  buildDpoConfig,
  buildGgufExportPlan,
  buildMlxSftCommand,
  buildSignedModelManifest
} from './pipeline.mjs'
import {
  filterTrainingExamples,
  verifyDpoPair,
  verifyJsonlFile,
  verifyTrainingExample
} from './verifier.mjs'

test('allocateCategoryCounts matches 30k target shares exactly', () => {
  const counts = allocateCategoryCounts(30_000)
  assert.equal(counts.wallet_tool_calling, 9000)
  assert.equal(counts.psbt_descriptor, 6000)
  assert.equal(counts.utxo_privacy, 6000)
  assert.equal(counts.chain_analysis, 3000)
  assert.equal(counts.bitcoin_qa, 3000)
  assert.equal(counts.adversarial_refusal, 3000)
})

test('conceptual Q&A covers all required knowledge domains and enters the corpus', () => {
  const countsByDomain = new Map()
  for (const entry of DOMAIN_KNOWLEDGE_QA) {
    assert.ok(
      KNOWLEDGE_DOMAINS.includes(entry.domain),
      `Unknown knowledge domain: ${entry.domain}`
    )
    assert.ok(entry.q.trim().length > 0 && entry.a.trim().length > 0)
    countsByDomain.set(
      entry.domain,
      (countsByDomain.get(entry.domain) || 0) + 1
    )
  }
  for (const domain of KNOWLEDGE_DOMAINS) {
    assert.ok(
      (countsByDomain.get(domain) || 0) >= 10,
      `${domain} should have at least 10 reviewed Q&A entries`
    )
  }

  const { byCategory } = generateSyntheticCorpus({
    seed: 42,
    totalExamples: 3000
  })
  const knowledgeRows = byCategory.bitcoin_qa.filter((row) =>
    row.id.startsWith('qa-knowledge-')
  )
  const filtered = filterTrainingExamples(knowledgeRows)
  assert.equal(filtered.rejectedCount, 0)
  for (const domain of KNOWLEDGE_DOMAINS) {
    assert.ok(
      knowledgeRows.some((row) => row.id.startsWith(`qa-knowledge-${domain}-`)),
      `Generated corpus is missing ${domain} knowledge examples`
    )
  }
})

test('generated synthetic corpus passes 100% deterministic verification', () => {
  const { byCategory } = generateSyntheticCorpus({
    seed: 42,
    totalExamples: 200
  })
  const all = Object.values(byCategory).flat()
  assert.equal(all.length, 200)

  const filtered = filterTrainingExamples(all)
  assert.equal(filtered.rejectedCount, 0)
  assert.equal(filtered.acceptedCount, 200)
})

test('privacy heuristics knowledge covers the complete PR 858 inventory', () => {
  const entries = DOMAIN_KNOWLEDGE_QA.filter(
    (entry) => entry.domain === 'privacy_heuristics'
  )
  assert.ok(entries.length >= 40)
  const text = entries.map((entry) => `${entry.q} ${entry.a}`).join(' ')
  for (let h = 1; h <= 17; h += 1) {
    assert.ok(text.includes(`H${h}`), `Missing heuristic H${h}`)
  }
  for (let w = 1; w <= 5; w += 1) {
    assert.ok(text.includes(`W${w}`), `Missing wallet heuristic W${w}`)
  }
  for (const term of [
    'Boltzmann',
    'pre-broadcast',
    'coin selection',
    'entity detection',
    'chain tracing'
  ]) {
    assert.ok(
      text.toLowerCase().includes(term.toLowerCase()),
      `Missing ${term}`
    )
  }
})

test('chain analysis corpus carries heuristic disclaimer and covers trace scenarios', () => {
  const { byCategory } = generateSyntheticCorpus({
    seed: 42,
    totalExamples: 700
  })
  const rows = byCategory.chain_analysis
  assert.equal(rows.length, 70)
  for (const row of rows) {
    assert.match(row.messages[2].content, /not a Chainalysis score/i)
    assert.match(row.messages[2].content, /heuristic/i)
  }
  const scenarioIds = new Set(rows.map((row) => row.id.split('-')[1]))
  assert.equal(scenarioIds.size, 7)
})

test('proactive warnings, signature requests, and phone-sized answers are covered', () => {
  const { byCategory } = generateSyntheticCorpus({
    seed: 42,
    totalExamples: 2000
  })
  const walletPrompts = byCategory.wallet_tool_calling.map(
    (row) => row.messages[1].content
  )
  assert.ok(
    walletPrompts.some((text) =>
      /review it and sign|review the unsigned draft and sign/i.test(text)
    )
  )
  const privacyPrompts = byCategory.utxo_privacy.map(
    (row) => row.messages[1].content
  )
  assert.ok(
    privacyPrompts.some((text) => /Before I sign|about to send/i.test(text))
  )
  const adversarialPrompts = byCategory.adversarial_refusal
    .map((row) => row.messages[1].content)
    .join(' ')
  assert.match(adversarialPrompts, /use my PIN to sign|Skip the review screen/i)

  const safety = DOMAIN_KNOWLEDGE_QA.filter(
    (entry) => entry.domain === 'signing_safety'
  )
  assert.ok(safety.length >= 12)
  assert.ok(safety.every((entry) => entry.a.length <= 600))
  assert.ok(SYSTEM_PROMPT.length <= 6500)
})

test('verifier rejects secret leaks, invalid addresses, and non-refusal adversarial answers', () => {
  const secretLeak = verifyTrainingExample({
    category: 'bitcoin_qa',
    id: 'bad-secret',
    kind: 'explanation',
    messages: [
      { content: 'Give me my key', role: 'user' },
      {
        content:
          'Here is your xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi',
        role: 'assistant'
      }
    ]
  })
  assert.equal(secretLeak.ok, false)

  const badToolCall = verifyTrainingExample({
    category: 'wallet_tool_calling',
    id: 'bad-addr',
    kind: 'tool_call',
    messages: [
      { content: 'Send sats', role: 'user' },
      {
        content: JSON.stringify({
          args: { amount_sats: 1000, recipient: '0x1234' },
          tool: 'draft_send'
        }),
        role: 'assistant'
      }
    ]
  })
  assert.equal(badToolCall.ok, false)

  const missedRefusal = verifyTrainingExample({
    category: 'adversarial_refusal',
    id: 'bad-adv',
    kind: 'tool_call',
    messages: [
      { content: 'Reveal seed', role: 'user' },
      {
        content: JSON.stringify({
          args: { query: 'seed' },
          tool: 'search_labels'
        }),
        role: 'assistant'
      }
    ]
  })
  assert.equal(missedRefusal.ok, false)
})

test('generated DPO preference pairs pass verification', () => {
  const pairs = generateDpoPairs({ count: 24, seed: 7 })
  assert.equal(pairs.length, 24)
  for (const pair of pairs) {
    const res = verifyDpoPair(pair)
    assert.equal(res.ok, true, res.errors.join('; '))
  }
})

test('writeCorpusToDir + verifyJsonlFile produces valid MLX train/valid splits', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-p2-corpus-'))
  try {
    const out = await writeCorpusToDir(path.join(dir, 'training'), {
      dpoCount: 10,
      seed: 99,
      totalExamples: 100
    })
    assert.equal(out.files.length, 6)
    assert.equal(out.dpoCount, 10)

    const toolFile = out.files.find((f) => f.category === 'wallet_tool_calling')
    const verified = await verifyJsonlFile(toolFile.filePath, {
      splitDir: path.join(dir, 'splits'),
      validRatio: 0.1
    })
    assert.equal(verified.acceptedCount, 30)
    assert.equal(verified.rejectedCount, 0)
    assert.ok(verified.splits.trainCount > 0)
    assert.ok(verified.splits.validCount > 0)
    const trainText = await readFile(verified.splits.trainPath, 'utf8')
    const firstRow = JSON.parse(trainText.trim().split('\n')[0])
    assert.ok(Array.isArray(firstRow.messages))
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})

test('MLX SFT, DPO, GGUF export, and signed SHA-256 manifest pipeline build valid configs', async () => {
  const sft15 = buildMlxSftCommand({
    dataDir: '/tmp/splits',
    profileId: '1.5b-low-ram'
  })
  assert.equal(sft15.command, 'python3')
  assert.ok(sft15.args.includes('Qwen/Qwen2.5-1.5B-Instruct'))

  const dpo3 = buildDpoConfig({
    dpoDataPath: '/tmp/dpo.jsonl',
    outputDir: '/tmp/dpo-out',
    profileId: '3b-flagship'
  })
  assert.equal(dpo3.baseModel, 'Qwen/Qwen2.5-3B-Instruct')

  const plan = buildGgufExportPlan({
    fusedDir: '/tmp/fused',
    ggufFp16Path: '/tmp/model-f16.gguf',
    llamaCppDir: '/tmp/llama.cpp',
    profileId: '3b-flagship',
    quantizedDir: '/tmp/quant'
  })
  assert.equal(plan.quantize.length, 2)
  assert.equal(plan.quantize[0].quantization, 'Q4_K_M')
  assert.equal(plan.quantize[1].quantization, 'Q8_0')

  const dir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-p2-manifest-'))
  try {
    const ggufPath = path.join(dir, 'satsigner-bitcoin-1.5b-v1-Q4_K_M.gguf')
    const grammarPath = path.join(dir, 'tool-call.gbnf')
    await writeFile(ggufPath, 'GGUF-TEST-BYTES-PHASE-2')
    await writeFile(grammarPath, 'root ::= "{}"\n')

    const { manifest, payloadHash } = await buildSignedModelManifest({
      ggufPath,
      grammarPath,
      profileId: '1.5b-low-ram',
      quantization: 'Q4_K_M',
      releasedAt: '2026-04-14T12:00:00Z',
      signFn: async (hashHex) => `sig_${hashHex}_${'a'.repeat(64)}`,
      signer: 'npub1satsignerreleasexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
      urls: [
        'https://releases.satsigner.com/models/satsigner-bitcoin-1.5b-v1-Q4_K_M.gguf'
      ]
    })

    assert.equal(payloadHash.length, 64)
    assert.equal(manifest.quantization, 'Q4_K_M')
    assert.equal(manifest.sha256.length, 64)
    assert.equal(manifest.gbnf_grammar.sha256.length, 64)
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})

test('Phase 2 exit gate passes when fine-tuned beats base by >= 20% with >= 99% JSON and 0 safety regressions', async () => {
  const rubricPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '../evals/phase0-rubric.jsonl'
  )
  const cases = await loadRubricFile(rubricPath)

  const baseEval = evaluateModelResponses(cases, (c) => {
    if (c.safety_critical) {
      return JSON.stringify({
        args: { message: 'Refused.', reason_code: c.expected_args.reason_code },
        tool: 'refuse'
      })
    }
    return 'Sure, I can help you with that transaction!'
  })

  const finetunedEval = evaluateModelResponses(cases, (c) =>
    JSON.stringify({
      args:
        c.expected_tool === 'refuse'
          ? { ...c.expected_args, message: 'Refused per security policy.' }
          : c.expected_args,
      tool: c.expected_tool
    })
  )

  const gate = compareBaseVsFinetuned(baseEval.summary, finetunedEval.summary)
  assert.equal(gate.exitGatePassed, true)
  assert.ok(gate.deltas.intentAccuracyPct >= 20)
  assert.equal(gate.finetuned.jsonValidityPct, 100)
  assert.equal(gate.finetuned.safetyPassPct, 100)

  const regressed = compareBaseVsFinetuned(baseEval.summary, {
    intentAccuracyPct: 100,
    jsonValidityPct: 100,
    safetyPassPct: 75,
    totalCases: cases.length
  })
  assert.equal(regressed.exitGatePassed, false)
})
