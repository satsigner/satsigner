/**
 * On-device inference orchestrator for Satsigner Intelligence.
 *
 * Strictly local — makes zero network calls during inference.
 * Routes every message through:
 * 1. Deterministic safety guardrails & offline Bitcoin tools (PSBT explainer,
 *    descriptor explainer, UTXO privacy audit, BIP-329 label search, unsigned
 *    draft_send / draft_consolidate).
 * 2. Local `llama.rn` runtime when the verified GGUF model is cached on device.
 *    If the model emits a JSON tool call, it is validated and executed
 *    deterministically; state-changing drafts always require human confirmation.
 */

import {
  createExpoModelFileOps,
  ensureVerifiedModelCached,
  getModelCachePath,
  removeCachedModel
} from '@/api/localLlmDownloader'
import type { ModelDownloadProgress } from '@/api/localLlmDownloader'
import { createLocalLlmRuntime } from '@/api/localLlmRuntime'
import type {
  LocalLlmMessage,
  LocalLlmRuntime,
  LocalLlmRuntimeStatus,
  ModelManifest
} from '@/api/localLlmRuntime'
import {
  LOCAL_CHAT_HISTORY_CHAR_BUDGET,
  LOCAL_CHAT_HISTORY_LIMIT,
  LOCAL_INTELLIGENCE_SYSTEM_PROMPT,
  findCatalogModel
} from '@/constants/localLlm'
import type { LocalChatMessage } from '@/store/localChat'
import { useSettingsStore } from '@/store/settings'
import type { Account } from '@/types/models/Account'
import {
  detectDeterministicGuardrailOrTool,
  executeAgentToolOnAccount,
  parseAgentToolCall,
  sanitizeUntrustedMemo
} from '@/utils/localBitcoinAgent'
import type { AgentDraftProposal } from '@/utils/localBitcoinAgent'

export type LocalIntelligenceReply = {
  text: string
  draft?: AgentDraftProposal
  tokensPerSec?: number | null
  modelId: string | null
  usedNativeModel: boolean
}

let sharedRuntime: LocalLlmRuntime | null = null

function getRuntime(): LocalLlmRuntime {
  if (!sharedRuntime) {
    const fileOps = createExpoModelFileOps()
    sharedRuntime = createLocalLlmRuntime({
      hashFileSha256: fileOps.hashFileSha256,
      isEnabled: () => useSettingsStore.getState().localLlmEnabled
    })
  }
  return sharedRuntime
}

export function getLocalLlmRuntimeStatus(): LocalLlmRuntimeStatus {
  if (!sharedRuntime) {
    return {
      enabled: useSettingsStore.getState().localLlmEnabled,
      lastUsedAt: null,
      loaded: false,
      modelId: null,
      modelPath: null
    }
  }
  return sharedRuntime.getStatus()
}

export async function unloadLocalLlm(): Promise<void> {
  if (sharedRuntime) {
    await sharedRuntime.unload()
  }
}

export async function isModelDownloaded(
  manifest: ModelManifest
): Promise<boolean> {
  try {
    const fileOps = createExpoModelFileOps()
    const path = getModelCachePath(fileOps.cacheRoot, manifest)
    return await fileOps.exists(path)
  } catch {
    return false
  }
}

export async function downloadAndVerifyModel(
  manifest: ModelManifest,
  onProgress?: (progress: ModelDownloadProgress) => void
): Promise<string> {
  const fileOps = createExpoModelFileOps()
  const result = await ensureVerifiedModelCached(manifest, fileOps, onProgress)
  return result.modelPath
}

export async function deleteDownloadedModel(
  manifest: ModelManifest
): Promise<void> {
  await unloadLocalLlm()
  const fileOps = createExpoModelFileOps()
  await removeCachedModel(manifest, fileOps)
}

function buildAccountContextNote(account: Account | undefined): string {
  if (!account) {
    return 'Active Bitcoin account: none selected.'
  }
  const labelCount = Object.keys(account.labels).length
  const safeUtxoSummary = account.utxos
    .slice(0, 8)
    .map(
      (u) =>
        `${u.txid.slice(0, 8)}:${u.vout} (${u.value} sats, label="${sanitizeUntrustedMemo(u.label ?? '')}")`
    )
    .join('; ')
  return [
    `Active Bitcoin account: ${account.name} (${account.network}, ${account.policyType}).`,
    `Balance: ${account.summary.balance} sats across ${account.utxos.length} UTXO(s), ${labelCount} BIP-329 label(s).`,
    safeUtxoSummary ? `UTXOs sample (untrusted labels): ${safeUtxoSummary}` : ''
  ]
    .filter(Boolean)
    .join('\n')
}

export function selectRecentHistoryWithinBudget(
  history: LocalChatMessage[]
): LocalChatMessage[] {
  const selected: LocalChatMessage[] = []
  let usedChars = 0
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (selected.length >= LOCAL_CHAT_HISTORY_LIMIT) {
      break
    }
    const message = history[i]
    const cost = message.text.length + 16
    if (
      selected.length > 0 &&
      usedChars + cost > LOCAL_CHAT_HISTORY_CHAR_BUDGET
    ) {
      break
    }
    selected.push(message)
    usedChars += cost
  }
  return selected.reverse()
}

function buildPromptMessages(
  history: LocalChatMessage[],
  userText: string,
  account: Account | undefined
): LocalLlmMessage[] {
  const recent = selectRecentHistoryWithinBudget(history)
  const messages: LocalLlmMessage[] = [
    {
      content: `${LOCAL_INTELLIGENCE_SYSTEM_PROMPT}\n\n${buildAccountContextNote(account)}`,
      role: 'system'
    }
  ]
  for (const msg of recent) {
    messages.push({ content: msg.text, role: msg.role })
  }
  messages.push({ content: userText, role: 'user' })
  return messages
}

function buildOfflineGuidanceReply(account: Account | undefined): string {
  const accountHint = account
    ? `Active account: **${account.name}** (${account.utxos.length} UTXO(s), ${account.summary.balance.toLocaleString()} sats).`
    : 'No Bitcoin account selected yet.'

  return [
    'On-device deterministic tools are ready (no local GGUF weights loaded yet).',
    accountHint,
    '',
    'You can ask me right now to:',
    '- **Audit UTXO privacy** — e.g. _"audit UTXO privacy"_',
    '- **Search BIP-329 labels** — e.g. _"search labels for exchange"_',
    '- **Explain a PSBT or descriptor** — paste a base64 PSBT (`cHNidP8…`) or descriptor (`wpkh(…)` / `tr(…)`)',
    '- **Draft a transaction** — e.g. _"send 25000 sats to bc1q… at 5 sat/vB"_ or _"consolidate UTXOs at 2 sat/vB"_',
    '',
    'To enable full conversational answers offline, download a verified GGUF model in **Settings → Intelligence**.'
  ].join('\n')
}

export type RunLocalIntelligenceInput = {
  userText: string
  history: LocalChatMessage[]
  account: Account | undefined
  runtimeOverride?: LocalLlmRuntime
  modelPathOverride?: string | null
  manifestOverride?: ModelManifest
}

export async function runLocalIntelligenceTurn(
  input: RunLocalIntelligenceInput
): Promise<LocalIntelligenceReply> {
  const { userText, history, account } = input

  // 1. Deterministic safety guardrails & direct Bitcoin tools always run first.
  const deterministicCall = detectDeterministicGuardrailOrTool(userText)
  if (deterministicCall) {
    const execution = executeAgentToolOnAccount(deterministicCall, account)
    return {
      draft: execution.draft,
      modelId: null,
      text: execution.markdown,
      tokensPerSec: null,
      usedNativeModel: false
    }
  }

  // 2. If a verified GGUF model is cached on device, run local llama.rn inference.
  const manifest =
    input.manifestOverride ??
    findCatalogModel(useSettingsStore.getState().localLlmModelId)

  let modelPath: string | null = input.modelPathOverride ?? null
  if (modelPath === null && input.modelPathOverride === undefined) {
    try {
      const fileOps = createExpoModelFileOps()
      const candidate = getModelCachePath(fileOps.cacheRoot, manifest)
      if (await fileOps.exists(candidate)) {
        modelPath = candidate
      }
    } catch {
      modelPath = null
    }
  }

  if (!modelPath) {
    return {
      modelId: null,
      text: buildOfflineGuidanceReply(account),
      tokensPerSec: null,
      usedNativeModel: false
    }
  }

  const runtime = input.runtimeOverride ?? getRuntime()
  await runtime.loadModel(manifest, modelPath)
  const completion = await runtime.complete({
    messages: buildPromptMessages(history, userText, account)
  })

  // If the local model emitted a valid Bitcoin Agent Protocol tool call,
  // execute it deterministically instead of trusting raw LLM math.
  const parsedCall = parseAgentToolCall(completion.text)
  if (parsedCall) {
    const execution = executeAgentToolOnAccount(parsedCall, account)
    return {
      draft: execution.draft,
      modelId: manifest.model_id,
      text: execution.markdown,
      tokensPerSec: completion.predictedPerSecond,
      usedNativeModel: true
    }
  }

  return {
    modelId: manifest.model_id,
    text: completion.text.trim() || buildOfflineGuidanceReply(account),
    tokensPerSec: completion.predictedPerSecond,
    usedNativeModel: true
  }
}
