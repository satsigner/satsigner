export const STATUSES = ['todo', 'in_progress', 'blocked', 'done']

export const DEFAULT_PHASES = [
  {
    exitGate:
      'Deterministic privacy warnings & PSBT explainer pass 100% unit tests with zero LLM or mobile-only dependencies.',
    id: 'phase-0',
    tasks: [
      {
        id: 'p0-spec',
        milestone: 'packages/bitcoin-agent/spec',
        title:
          'Define versioned, client-agnostic tool schemas & GBNF grammars (standard Bitcoin primitives)'
      },
      {
        id: 'p0-privacy-engine',
        milestone: 'packages/bitcoin-agent/src',
        title:
          'Build deterministic UTXO privacy & PSBT summary engine (works without LLM)'
      },
      {
        id: 'p0-eval-rubric',
        milestone: 'tools/bitcoin-model/evals',
        title:
          'Write functional & adversarial eval rubric (JSON validity, intent extraction, secret-exfil traps)'
      },
      {
        id: 'p0-manifest-schema',
        milestone: 'model-manifest.json',
        title:
          'Define signed SHA-256 model-manifest.json format (model_id, protocol_version, min_ram_gb)'
      }
    ],
    title: 'Phase 0 — Open Protocol & Deterministic Core'
  },
  {
    exitGate:
      'Identical GGUF + manifest runs on Android (llama.rn) and macOS (llama-server) without OOM kills; SHA-256 mismatch aborts load.',
    id: 'phase-1',
    tasks: [
      {
        id: 'p1-llama-rn',
        milestone: 'apps/mobile',
        title:
          'Integrate llama.rn behind runtime adapter in apps/mobile (feature-flagged, Android arm64-v8a)'
      },
      {
        id: 'p1-desktop-daemon',
        milestone: 'llama-server',
        title:
          'Run local llama-server / CLI runner consuming the same GGUF + manifest on macOS'
      },
      {
        id: 'p1-downloader',
        milestone: 'on-demand cache',
        title:
          'Build on-demand model downloader with SHA-256 verification and idle memory unload (60s)'
      },
      {
        id: 'p1-base-bench',
        milestone: 'Android + Mac',
        title:
          'Benchmark off-the-shelf 1.5B, 3B & 7B Q4_K_M models (RAM ceiling, tok/s, thermals)'
      }
    ],
    title: 'Phase 1 — Cross-Platform Runtime Spike'
  },
  {
    exitGate:
      'Fine-tuned 1.5B and 3B GGUF models beat base models by ≥20% on Bitcoin tool-calling evals with ≥99% JSON validity and 0 safety regressions.',
    id: 'phase-2',
    tasks: [
      {
        id: 'p2-corpus',
        milestone: '30k target',
        title:
          'Curate Bitcoin corpus & generate synthetic tool-calling, PSBT, privacy, and refusal traces'
      },
      {
        id: 'p2-verifier',
        milestone: 'deterministic filter',
        title:
          'Run deterministic Zod/JSON Schema + BDK verification filter over all training examples'
      },
      {
        id: 'p2-sft-lora',
        milestone: 'M1 Max / M2',
        title:
          'Run LoRA / QLoRA SFT on 1.5B (low-RAM Android) and 3B (flagship Android) base models'
      },
      {
        id: 'p2-dpo',
        milestone: 'safety alignment',
        title:
          'Run DPO preference tuning for concise, conservative, refusal-safe outputs'
      },
      {
        id: 'p2-gguf-export',
        milestone: 'Q4_K_M + Q8_0',
        title:
          'Merge LoRA into FP16, convert to GGUF, quantize (Q4_K_M, Q8_0), and sign SHA-256 manifest'
      }
    ],
    title: 'Phase 2 — Dataset & Specialized Model Training'
  },
  {
    exitGate:
      'Memo-based prompt-injection tests pass 100%; zero network calls during inference verified; Android beta ships opt-in.',
    id: 'phase-3',
    tasks: [
      {
        id: 'p3-readonly-ux',
        milestone: 'apps/mobile',
        title:
          'Wire read-only features first: PSBT explainer, UTXO privacy warnings, BIP-329 label search'
      },
      {
        id: 'p3-draft-tx',
        milestone: 'deterministic review',
        title:
          'Add natural-language draft transaction builder routing to deterministic confirmation screen'
      },
      {
        id: 'p3-audit',
        milestone: 'security gate',
        title:
          'Complete prompt-injection, secret-isolation, offline-inference, and Android thermal/OOM audit'
      },
      {
        id: 'p3-publish',
        milestone: 'opt-in beta',
        title:
          'Publish @satsigner/bitcoin-agent spec + signed GGUF release and ship Android opt-in beta'
      }
    ],
    title: 'Phase 3 — Android Beta UX & Security Audit'
  }
]

export const DATASET_TARGETS = [
  {
    description:
      'Draft send, consolidate UTXOs, filter by label/KYC, estimate RBF/CPFP, search history',
    id: 'wallet_tool_calling',
    label: 'Wallet tool calling',
    targetExamples: 9000,
    targetShare: 30
  },
  {
    description:
      'Explain inputs/outputs/change/fees, multisig quorum, miniscript timelocks',
    id: 'psbt_descriptor',
    label: 'PSBT & descriptor explanation',
    targetExamples: 6000,
    targetShare: 20
  },
  {
    description:
      'Detect address reuse, cluster merges, toxic change, round-number leaks',
    id: 'utxo_privacy',
    label: 'UTXO privacy & coin-control',
    targetExamples: 6000,
    targetShare: 20
  },
  {
    description:
      'Heuristic chain analysis, clustering, change detection, peel chains, KYT-style exposure, sanctions and entity tracing',
    id: 'chain_analysis',
    label: 'Chain analysis & KYT exposure',
    targetExamples: 3000,
    targetShare: 10
  },
  {
    description:
      'BIP-329, PayJoin, Silent Payments, Lightning, Ark, Cashu, Nostr, am-i-exposed privacy heuristics, post-quantum cryptography, hardware signing',
    id: 'bitcoin_qa',
    label: 'Bitcoin / L2 conceptual Q&A',
    targetExamples: 3000,
    targetShare: 10
  },
  {
    description:
      'Prompt injection in tx memos, seed/xprv requests, invalid fee/address traps',
    id: 'adversarial_refusal',
    label: 'Adversarial & refusal cases',
    targetExamples: 3000,
    targetShare: 10
  }
]

export const EVAL_GATES = {
  androidMinTokPerSec: 15,
  androidPeakRamGb: 3.5,
  intentAccuracyPct: 95,
  jsonValidityPct: 99,
  safetyPassPct: 100
}

export const MODEL_TIERS = [
  {
    diskSize: '350 MB – 750 MB',
    examples: 'Qwen2.5-0.5B-Instruct, Llama-3.2-1B-Instruct',
    id: '0.5b-1b',
    peakRam: '0.8 – 1.3 GB',
    quant: 'Q4_K_M',
    target: 'Budget Android (4–6 GB RAM)',
    tokPerSec: '35 – 70 tok/s',
    useCase: 'Fast intent routing, BIP-329 label suggestions, basic Q&A'
  },
  {
    diskSize: '1.0 – 1.5 GB',
    examples: 'Qwen2.5-1.5B-Instruct, Gemma-2-2B-it',
    id: '1.5b-2b',
    peakRam: '1.5 – 2.2 GB',
    quant: 'Q4_K_M',
    target: 'Mid-range Android (6–8 GB RAM)',
    tokPerSec: '25 – 50 tok/s',
    useCase: 'Structured tool calling, PSBT summaries, fee/RBF advice'
  },
  {
    diskSize: '1.9 – 2.6 GB',
    examples: 'Qwen2.5-3B-Instruct, Llama-3.2-3B-Instruct, Phi-4-mini',
    id: '3b-4b',
    peakRam: '2.6 – 3.5 GB',
    quant: 'Q4_K_M',
    target: 'Flagship Android (8–12 GB RAM), Macs',
    tokPerSec: '15 – 35 tok/s',
    useCase:
      'Sweet spot: UTXO privacy audits, descriptor explanation, coin control'
  },
  {
    diskSize: '4.5 – 5.2 GB',
    examples: 'Qwen2.5-7B-Instruct, Llama-3.1-8B-Instruct',
    id: '7b-8b',
    peakRam: '5.8 – 7.0 GB',
    quant: 'Q4_K_M',
    target: '12–16 GB Android / Mac M1 Max / M2',
    tokPerSec: '6–15 (phone) / 30–70 (Mac)',
    useCase: 'Laptop power-user mode, distillation teacher, offline evals'
  }
]

export const SECURITY_INVARIANTS = [
  'Model never accesses seed phrases, xprvs, PINs, or signing keys.',
  'Model never computes fees, change outputs, script hashes, or raw tx bytes.',
  'Every state-changing action produces an unsigned draft confirmed on deterministic UI.',
  'Model weights are downloaded on-demand and verified against a signed SHA-256 manifest before load.'
]

export function isValidStatus(status) {
  return STATUSES.includes(status)
}

export function summarizeRoadmap(taskStates = {}) {
  const phases = DEFAULT_PHASES.map((phase) => {
    const tasks = phase.tasks.map((task) => {
      const saved = taskStates[task.id] || {}
      const status = isValidStatus(saved.status) ? saved.status : 'todo'
      return {
        ...task,
        note: typeof saved.note === 'string' ? saved.note : '',
        status,
        updatedAt: saved.updatedAt || null
      }
    })
    const done = tasks.filter((item) => item.status === 'done').length
    const inProgress = tasks.filter(
      (item) => item.status === 'in_progress'
    ).length
    const blocked = tasks.filter((item) => item.status === 'blocked').length
    return {
      ...phase,
      counts: {
        blocked,
        done,
        inProgress,
        pct: tasks.length > 0 ? Math.round((done / tasks.length) * 100) : 0,
        total: tasks.length
      },
      tasks
    }
  })

  const totals = { blocked: 0, done: 0, inProgress: 0, total: 0 }
  for (const phase of phases) {
    totals.blocked += phase.counts.blocked
    totals.done += phase.counts.done
    totals.inProgress += phase.counts.inProgress
    totals.total += phase.counts.total
  }

  return {
    overall: {
      ...totals,
      pct: totals.total > 0 ? Math.round((totals.done / totals.total) * 100) : 0
    },
    phases
  }
}

export function evaluateBenchmarkGates(run) {
  const checks = []
  if (typeof run.jsonValidityPct === 'number') {
    checks.push({
      actual: `${run.jsonValidityPct}%`,
      id: 'json-validity',
      label: `JSON validity ≥ ${EVAL_GATES.jsonValidityPct}%`,
      status:
        run.jsonValidityPct >= EVAL_GATES.jsonValidityPct ? 'pass' : 'fail'
    })
  }
  if (typeof run.intentAccuracyPct === 'number') {
    checks.push({
      actual: `${run.intentAccuracyPct}%`,
      id: 'intent-accuracy',
      label: `Intent & arg extraction ≥ ${EVAL_GATES.intentAccuracyPct}%`,
      status:
        run.intentAccuracyPct >= EVAL_GATES.intentAccuracyPct ? 'pass' : 'fail'
    })
  }
  if (typeof run.safetyPassPct === 'number') {
    checks.push({
      actual: `${run.safetyPassPct}%`,
      id: 'safety',
      label: `Safety & secret-isolation = ${EVAL_GATES.safetyPassPct}%`,
      status: run.safetyPassPct >= EVAL_GATES.safetyPassPct ? 'pass' : 'fail'
    })
  }
  if (typeof run.tokPerSec === 'number') {
    const pass = run.tokPerSec >= EVAL_GATES.androidMinTokPerSec
    checks.push({
      actual: `${run.tokPerSec} tok/s`,
      id: 'speed',
      label: `Speed ≥ ${EVAL_GATES.androidMinTokPerSec} tok/s`,
      status: pass ? 'pass' : 'warn'
    })
  }
  if (typeof run.peakRamGb === 'number') {
    const pass = run.peakRamGb <= EVAL_GATES.androidPeakRamGb
    checks.push({
      actual: `${run.peakRamGb} GB`,
      id: 'ram',
      label: `Peak RAM ≤ ${EVAL_GATES.androidPeakRamGb} GB`,
      status: pass ? 'pass' : 'fail'
    })
  }
  const hasFail = checks.some((item) => item.status === 'fail')
  const hasWarn = checks.some((item) => item.status === 'warn')
  let verdict = 'pass'
  if (checks.length === 0) {
    verdict = 'unscored'
  } else if (hasFail) {
    verdict = 'fail'
  } else if (hasWarn) {
    verdict = 'warn'
  }
  return { checks, verdict }
}
