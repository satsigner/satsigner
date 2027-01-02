import {
  DEFAULT_IDLE_UNLOAD_MS,
  createLocalLlmRuntime,
  verifyManifestSha256
} from '@/api/localLlmRuntime'
import type { LlamaContextLike, ModelManifest } from '@/api/localLlmRuntime'

const VALID_SHA = 'a'.repeat(64)
const WRONG_SHA = 'b'.repeat(64)

function makeManifest(overrides: Partial<ModelManifest> = {}): ModelManifest {
  return {
    base_model: 'Qwen/Qwen2.5-1.5B-Instruct',
    chat_template: 'chatml',
    context_length: 4096,
    display_name: 'Satsigner Test 1.5B',
    format: 'gguf',
    gbnf_grammar: {
      sha256: 'c'.repeat(64),
      version: '0.1.0'
    },
    min_ram_gb: 2,
    model_id: 'satsigner-test-1.5b-q4km',
    protocol_version: '0.1.0',
    quantization: 'Q4_K_M',
    recommended_ram_gb: 4,
    schema_version: '1.0.0',
    sha256: VALID_SHA,
    signature: {
      scheme: 'nostr-bip340',
      sig: 'd'.repeat(128),
      signer: 'npub1satsignerexamplepinnedkey000000000000000000000000000'
    },
    size_bytes: 1024,
    urls: ['https://example.com/model.gguf'],
    ...overrides
  }
}

function makeFakeContext(): LlamaContextLike & {
  release: jest.Mock
  completion: jest.Mock
} {
  return {
    bench: jest.fn(),
    clearCache: jest.fn(),
    completion: jest.fn(async () => ({
      text: '{"tool":"refuse","args":{"reason":"no secrets"}}',
      timings: { predicted_per_second: 31.5 },
      tokens_evaluated: 20,
      tokens_predicted: 11
    })) as unknown as LlamaContextLike['completion'],
    release: jest.fn(async () => undefined)
  } as unknown as LlamaContextLike & {
    release: jest.Mock
    completion: jest.Mock
  }
}

describe('localLlmRuntime', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('refuses to load when feature flag is disabled', async () => {
    const initLlamaFn = jest.fn()
    const runtime = createLocalLlmRuntime({
      hashFileSha256: async () => VALID_SHA,
      initLlamaFn,
      isEnabled: () => false
    })

    await expect(
      runtime.loadModel(makeManifest(), '/cache/model.gguf')
    ).rejects.toThrow(/disabled by feature flag/i)
    expect(initLlamaFn).not.toHaveBeenCalled()
  })

  it('aborts model load before calling initLlama when SHA-256 mismatches', async () => {
    const initLlamaFn = jest.fn()
    const runtime = createLocalLlmRuntime({
      hashFileSha256: async () => WRONG_SHA,
      initLlamaFn,
      isEnabled: () => true
    })

    await expect(
      runtime.loadModel(makeManifest(), '/cache/tampered.gguf')
    ).rejects.toThrow(/SHA-256 mismatch/i)
    expect(initLlamaFn).not.toHaveBeenCalled()
    expect(runtime.getStatus().loaded).toBe(false)
  })

  it('loads verified model, runs grammar-constrained completion, and unloads after 60s idle', async () => {
    const fakeCtx = makeFakeContext()
    const initLlamaFn = jest.fn(async () => fakeCtx)

    const runtime = createLocalLlmRuntime({
      hashFileSha256: async () => VALID_SHA,
      idleUnloadMs: DEFAULT_IDLE_UNLOAD_MS,
      initLlamaFn,
      isEnabled: () => true
    })

    await runtime.loadModel(makeManifest(), '/cache/model.gguf')
    expect(initLlamaFn).toHaveBeenCalledWith(
      expect.objectContaining({
        model: '/cache/model.gguf',
        n_ctx: 4096,
        use_mlock: false
      })
    )
    expect(runtime.getStatus().loaded).toBe(true)

    const result = await runtime.complete({
      grammar: 'root ::= "ok"',
      messages: [{ content: 'Export my seed', role: 'user' }]
    })
    expect(result.text).toContain('"tool":"refuse"')
    expect(result.predictedPerSecond).toBe(31.5)
    expect(fakeCtx.completion).toHaveBeenCalledWith(
      expect.objectContaining({
        grammar: 'root ::= "ok"',
        temperature: 0
      })
    )

    jest.advanceTimersByTime(DEFAULT_IDLE_UNLOAD_MS - 1)
    expect(fakeCtx.release).not.toHaveBeenCalled()

    jest.advanceTimersByTime(1)
    await Promise.resolve()
    expect(fakeCtx.release).toHaveBeenCalledTimes(1)
    expect(runtime.getStatus().loaded).toBe(false)
  })

  it('verifyManifestSha256 rejects malformed digests', () => {
    expect(verifyManifestSha256(VALID_SHA, 'not-hex').ok).toBe(false)
    expect(verifyManifestSha256(VALID_SHA, VALID_SHA.toUpperCase()).ok).toBe(
      true
    )
  })
})
