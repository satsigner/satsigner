/**
 * Feature-flagged on-device Bitcoin LLM runtime adapter (`llama.rn`).
 *
 * Security invariants (PR #837):
 * - Off by default (feature-flagged, opt-in only).
 * - Verifies GGUF SHA-256 against the model manifest BEFORE calling initLlama;
 *   a mismatch aborts load immediately.
 * - Unloads the native context after an idle timeout (default 60s) to stay
 *   within Android RAM ceilings and avoid OOM kills.
 * - Never touches seeds, xprvs, PINs, or signing keys.
 */

import { initLlama } from 'llama.rn'
import type { ContextParams, LlamaContext } from 'llama.rn'

export const DEFAULT_IDLE_UNLOAD_MS = 60_000
export const DEFAULT_MAX_TOKENS = 256
export const DEFAULT_TEMPERATURE = 0

const SHA256_RE = /^[0-9a-f]{64}$/
const MODEL_ID_RE = /^[a-z0-9][a-z0-9._-]{2,127}$/
const HTTPS_URL_RE = /^https:\/\/.+/

export type ModelManifest = {
  schema_version: '1.0.0'
  model_id: string
  display_name?: string
  base_model?: string
  protocol_version: string
  format: 'gguf'
  quantization: 'Q4_K_M' | 'Q8_0' | 'IQ3_M' | 'Q3_K_M' | 'FP16'
  size_bytes: number
  sha256: string
  min_ram_gb: number
  recommended_ram_gb?: number
  context_length: number
  chat_template: 'chatml' | 'llama3' | 'gemma2' | 'phi4' | 'gguf-embedded'
  gbnf_grammar: {
    version: string
    sha256: string
  }
  urls: string[]
  released_at?: string
  signature: {
    scheme: 'nostr-bip340' | 'minisign' | 'pgp'
    signer: string
    sig: string
  }
}

export type LocalLlmMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export type LocalLlmCompletionRequest = {
  messages: LocalLlmMessage[]
  grammar?: string
  maxTokens?: number
  temperature?: number
  stop?: string[]
}

export type LocalLlmCompletionResult = {
  text: string
  tokensPredicted: number
  tokensEvaluated: number
  predictedPerSecond: number | null
}

export type LocalLlmRuntimeStatus = {
  enabled: boolean
  loaded: boolean
  modelId: string | null
  modelPath: string | null
  lastUsedAt: number | null
}

export type LlamaContextLike = Pick<
  LlamaContext,
  'completion' | 'release' | 'clearCache' | 'bench'
>

export type LocalLlmRuntimeDeps = {
  isEnabled: () => boolean
  hashFileSha256: (filePath: string) => Promise<string>
  initLlamaFn?: (params: ContextParams) => Promise<LlamaContextLike>
  idleUnloadMs?: number
  now?: () => number
  nThreads?: number
  nGpuLayers?: number
}

export type LocalLlmRuntime = {
  getStatus: () => LocalLlmRuntimeStatus
  loadModel: (manifest: ModelManifest, modelPath: string) => Promise<void>
  complete: (
    request: LocalLlmCompletionRequest
  ) => Promise<LocalLlmCompletionResult>
  unload: () => Promise<void>
}

export function validateManifestBasic(manifest: ModelManifest): {
  ok: boolean
  errors: string[]
} {
  const errors: string[] = []
  if (manifest.schema_version !== '1.0.0') {
    errors.push('schema_version must be "1.0.0"')
  }
  if (!MODEL_ID_RE.test(manifest.model_id)) {
    errors.push('model_id is invalid')
  }
  if (manifest.format !== 'gguf') {
    errors.push('format must be "gguf"')
  }
  if (!SHA256_RE.test(manifest.sha256)) {
    errors.push('sha256 must be 64 lowercase hex characters')
  }
  if (!Number.isInteger(manifest.size_bytes) || manifest.size_bytes < 1) {
    errors.push('size_bytes must be a positive integer')
  }
  if (
    !Number.isInteger(manifest.context_length) ||
    manifest.context_length < 512 ||
    manifest.context_length > 131_072
  ) {
    errors.push('context_length out of bounds')
  }
  if (
    !Array.isArray(manifest.urls) ||
    manifest.urls.length === 0 ||
    !manifest.urls.every((url) => HTTPS_URL_RE.test(url))
  ) {
    errors.push('urls must be a non-empty array of https:// URLs')
  }
  return { errors, ok: errors.length === 0 }
}

export function verifyManifestSha256(
  expectedSha256: string,
  actualSha256: string
): { ok: boolean; reason: string | null } {
  const normalizedExpected = expectedSha256.trim().toLowerCase()
  const normalizedActual = actualSha256.trim().toLowerCase()
  if (!SHA256_RE.test(normalizedExpected)) {
    return { ok: false, reason: 'Manifest SHA-256 is not valid 64-char hex' }
  }
  if (!SHA256_RE.test(normalizedActual)) {
    return { ok: false, reason: 'Actual SHA-256 is not valid 64-char hex' }
  }
  if (normalizedExpected !== normalizedActual) {
    return {
      ok: false,
      reason: `SHA-256 mismatch — aborting model load (expected ${normalizedExpected}, got ${normalizedActual})`
    }
  }
  return { ok: true, reason: null }
}

export function createLocalLlmRuntime(
  deps: LocalLlmRuntimeDeps
): LocalLlmRuntime {
  const initFn = deps.initLlamaFn ?? initLlama
  const idleUnloadMs = deps.idleUnloadMs ?? DEFAULT_IDLE_UNLOAD_MS
  const now = deps.now ?? Date.now

  const state: {
    context: LlamaContextLike | null
    modelId: string | null
    modelPath: string | null
    lastUsedAt: number | null
    idleTimer: ReturnType<typeof setTimeout> | null
  } = {
    context: null,
    idleTimer: null,
    lastUsedAt: null,
    modelId: null,
    modelPath: null
  }

  function clearIdleTimer() {
    if (state.idleTimer !== null) {
      clearTimeout(state.idleTimer)
      state.idleTimer = null
    }
  }

  async function unload(): Promise<void> {
    clearIdleTimer()
    const current = state.context
    state.context = null
    state.modelId = null
    state.modelPath = null
    if (current) {
      await current.release()
    }
  }

  function scheduleIdleUnload() {
    clearIdleTimer()
    if (idleUnloadMs <= 0) {
      return
    }
    state.idleTimer = setTimeout(() => {
      unload().catch(() => {
        // Best-effort idle release; context pointer is already cleared.
      })
    }, idleUnloadMs)
  }

  async function loadModel(
    manifest: ModelManifest,
    modelPath: string
  ): Promise<void> {
    if (!deps.isEnabled()) {
      throw new Error(
        'On-device Bitcoin model is disabled by feature flag. Enable it in settings first.'
      )
    }

    const validation = validateManifestBasic(manifest)
    if (!validation.ok) {
      throw new Error(`Invalid model manifest: ${validation.errors.join('; ')}`)
    }

    const actualSha256 = await deps.hashFileSha256(modelPath)
    const digestCheck = verifyManifestSha256(manifest.sha256, actualSha256)
    if (!digestCheck.ok) {
      throw new Error(digestCheck.reason ?? 'SHA-256 mismatch')
    }

    if (
      state.context &&
      state.modelId === manifest.model_id &&
      state.modelPath === modelPath
    ) {
      state.lastUsedAt = now()
      scheduleIdleUnload()
      return
    }

    await unload()

    const contextParams: ContextParams = {
      model: modelPath,
      n_ctx: manifest.context_length,
      n_gpu_layers: deps.nGpuLayers ?? 0,
      use_mlock: false
    }
    if (deps.nThreads && deps.nThreads > 0) {
      contextParams.n_threads = deps.nThreads
    }

    state.context = await initFn(contextParams)
    state.modelId = manifest.model_id
    state.modelPath = modelPath
    state.lastUsedAt = now()
    scheduleIdleUnload()
  }

  async function complete(
    request: LocalLlmCompletionRequest
  ): Promise<LocalLlmCompletionResult> {
    if (!deps.isEnabled()) {
      throw new Error('On-device Bitcoin model is disabled by feature flag.')
    }
    if (!state.context) {
      throw new Error('No local model loaded. Call loadModel() first.')
    }

    clearIdleTimer()
    state.lastUsedAt = now()

    try {
      const result = await state.context.completion({
        grammar: request.grammar,
        messages: request.messages,
        n_predict: request.maxTokens ?? DEFAULT_MAX_TOKENS,
        stop: request.stop,
        temperature: request.temperature ?? DEFAULT_TEMPERATURE
      })
      state.lastUsedAt = now()
      scheduleIdleUnload()
      return {
        predictedPerSecond:
          typeof result.timings?.predicted_per_second === 'number'
            ? result.timings.predicted_per_second
            : null,
        text: result.text,
        tokensEvaluated: result.tokens_evaluated,
        tokensPredicted: result.tokens_predicted
      }
    } catch (error) {
      scheduleIdleUnload()
      throw error
    }
  }

  function getStatus(): LocalLlmRuntimeStatus {
    return {
      enabled: deps.isEnabled(),
      lastUsedAt: state.lastUsedAt,
      loaded: state.context !== null,
      modelId: state.modelId,
      modelPath: state.modelPath
    }
  }

  return {
    complete,
    getStatus,
    loadModel,
    unload
  }
}
