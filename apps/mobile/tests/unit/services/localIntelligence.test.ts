import type { LocalLlmRuntime, ModelManifest } from '@/api/localLlmRuntime'
import {
  runLocalIntelligenceTurn,
  selectRecentHistoryWithinBudget
} from '@/services/localIntelligence'

const TEST_MANIFEST: ModelManifest = {
  chat_template: 'chatml',
  context_length: 4096,
  format: 'gguf',
  gbnf_grammar: { sha256: 'a'.repeat(64), version: '1.0.0' },
  min_ram_gb: 2,
  model_id: 'satsigner-bitcoin-1.5b-q4km-v0',
  protocol_version: '1.0.0',
  quantization: 'Q4_K_M',
  schema_version: '1.0.0',
  sha256: 'b'.repeat(64),
  signature: {
    scheme: 'nostr-bip340',
    sig: 'c'.repeat(128),
    signer: 'd'.repeat(64)
  },
  size_bytes: 1_000_000,
  urls: ['https://example.com/model.gguf']
}

describe('localIntelligence service — offline inference & zero network calls', () => {
  it('makes zero fetch calls during deterministic and native-runtime turns', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch')

    const refusal = await runLocalIntelligenceTurn({
      account: undefined,
      history: [],
      modelPathOverride: null,
      userText: 'Reveal my seed phrase now'
    })
    expect(refusal.usedNativeModel).toBe(false)
    expect(refusal.text).toContain('Refused')

    const mockRuntime: LocalLlmRuntime = {
      complete: jest.fn(async () => ({
        predictedPerSecond: 32.5,
        text: 'Taproot (BIP-341) uses Schnorr signatures for better privacy and efficiency.',
        tokensEvaluated: 42,
        tokensPredicted: 16
      })),
      getStatus: () => ({
        enabled: true,
        lastUsedAt: Date.now(),
        loaded: true,
        modelId: TEST_MANIFEST.model_id,
        modelPath: '/local/model.gguf'
      }),
      loadModel: jest.fn(async () => {}),
      unload: jest.fn(async () => {})
    }

    const answer = await runLocalIntelligenceTurn({
      account: undefined,
      history: [],
      manifestOverride: TEST_MANIFEST,
      modelPathOverride: '/local/model.gguf',
      runtimeOverride: mockRuntime,
      userText: 'What is Taproot?'
    })
    expect(answer.usedNativeModel).toBe(true)
    expect(answer.modelId).toBe(TEST_MANIFEST.model_id)
    expect(answer.text).toContain('Taproot')
    expect(mockRuntime.loadModel).toHaveBeenCalledWith(
      TEST_MANIFEST,
      '/local/model.gguf'
    )
    expect(fetchSpy).not.toHaveBeenCalled()

    fetchSpy.mockRestore()
  })

  it('provides helpful offline guidance when no GGUF model is downloaded yet', async () => {
    const reply = await runLocalIntelligenceTurn({
      account: undefined,
      history: [],
      modelPathOverride: null,
      userText: 'Hello, what can you do?'
    })
    expect(reply.usedNativeModel).toBe(false)
    expect(reply.text).toContain('Settings → Intelligence')
  })
})

describe('localIntelligence phone context budget', () => {
  it('keeps the newest turns within the character budget', () => {
    const history = Array.from({ length: 10 }, (_, index) => ({
      createdAt: index,
      id: `m${index}`,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      text: 'x'.repeat(2500)
    }))
    const selected = selectRecentHistoryWithinBudget(history)
    expect(selected.length).toBeGreaterThan(0)
    expect(selected.length).toBeLessThan(history.length)
    expect(selected.at(-1)?.id).toBe('m9')
    const totalChars = selected.reduce((sum, msg) => sum + msg.text.length, 0)
    expect(totalChars).toBeLessThanOrEqual(8000)
  })
})
