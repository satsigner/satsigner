import {
  ensureVerifiedModelCached,
  getModelCachePath,
  removeCachedModel
} from '@/api/localLlmDownloader'
import type { ModelFileOps } from '@/api/localLlmDownloader'
import type { ModelManifest } from '@/api/localLlmRuntime'

const GOOD_SHA = '1'.repeat(64)
const BAD_SHA = '2'.repeat(64)

function makeManifest(overrides: Partial<ModelManifest> = {}): ModelManifest {
  return {
    base_model: 'Qwen/Qwen2.5-1.5B-Instruct',
    chat_template: 'chatml',
    context_length: 4096,
    format: 'gguf',
    gbnf_grammar: {
      sha256: '3'.repeat(64),
      version: '0.1.0'
    },
    min_ram_gb: 2,
    model_id: 'satsigner-1.5b',
    protocol_version: '0.1.0',
    quantization: 'Q4_K_M',
    schema_version: '1.0.0',
    sha256: GOOD_SHA,
    signature: {
      scheme: 'nostr-bip340',
      sig: '4'.repeat(128),
      signer: 'npub1satsignerexamplepinnedkey000000000000000000000000000'
    },
    size_bytes: 2048,
    urls: [
      'https://mirror-1.example.com/model.gguf',
      'https://mirror-2.example.com/model.gguf'
    ],
    ...overrides
  }
}

function makeMemoryFileOps(
  initialFiles: Record<string, string> = {},
  urlToDigest: Record<string, string> = {}
) {
  const files = new Map<string, string>(Object.entries(initialFiles))
  const deleted: string[] = []
  const downloadedUrls: string[] = []

  const ops: ModelFileOps = {
    cacheRoot: 'file:///app-docs/',
    async deleteFile(uri) {
      deleted.push(uri)
      files.delete(uri)
    },
    async downloadToFile(url, destUri, onProgress) {
      downloadedUrls.push(url)
      const digest = urlToDigest[url]
      if (!digest) {
        throw new Error('404 not found')
      }
      onProgress?.({ bytesWritten: 1024, fraction: 0.5, totalBytes: 2048 })
      onProgress?.({ bytesWritten: 2048, fraction: 1, totalBytes: 2048 })
      files.set(destUri, digest)
    },
    async ensureDir() {
      // no-op in memory
    },
    async exists(uri) {
      return files.has(uri)
    },
    async hashFileSha256(uri) {
      const value = files.get(uri)
      if (!value) {
        throw new Error(`Missing file ${uri}`)
      }
      return value
    },
    async moveFile(fromUri, toUri) {
      const value = files.get(fromUri)
      if (!value) {
        throw new Error(`Missing source ${fromUri}`)
      }
      files.set(toUri, value)
      files.delete(fromUri)
    }
  }

  return { deleted, downloadedUrls, files, ops }
}

describe('localLlmDownloader', () => {
  it('returns cached model without re-downloading when SHA-256 matches', async () => {
    const manifest = makeManifest()
    const targetPath = getModelCachePath('file:///app-docs/', manifest)
    const { downloadedUrls, ops } = makeMemoryFileOps({
      [targetPath]: GOOD_SHA
    })

    const result = await ensureVerifiedModelCached(manifest, ops)
    expect(result.fromCache).toBe(true)
    expect(result.modelPath).toBe(targetPath)
    expect(downloadedUrls).toHaveLength(0)
  })

  it('evicts corrupted cache, rejects tampered mirror, and falls back to verified mirror', async () => {
    const manifest = makeManifest()
    const targetPath = getModelCachePath('file:///app-docs/', manifest)
    const { downloadedUrls, files, ops } = makeMemoryFileOps(
      { [targetPath]: BAD_SHA },
      {
        'https://mirror-1.example.com/model.gguf': BAD_SHA,
        'https://mirror-2.example.com/model.gguf': GOOD_SHA
      }
    )

    const progressFractions: number[] = []
    const result = await ensureVerifiedModelCached(manifest, ops, (p) => {
      progressFractions.push(p.fraction)
    })

    expect(result.fromCache).toBe(false)
    expect(result.downloadedFrom).toBe(
      'https://mirror-2.example.com/model.gguf'
    )
    expect(downloadedUrls).toEqual([
      'https://mirror-1.example.com/model.gguf',
      'https://mirror-2.example.com/model.gguf'
    ])
    expect(files.get(targetPath)).toBe(GOOD_SHA)
    expect(files.has(`${targetPath}.part`)).toBe(false)
    expect(progressFractions).toContain(1)
  })

  it('aborts and leaves no artifact if every mirror fails SHA-256 verification', async () => {
    const manifest = makeManifest()
    const targetPath = getModelCachePath('file:///app-docs/', manifest)
    const { files, ops } = makeMemoryFileOps(
      {},
      {
        'https://mirror-1.example.com/model.gguf': BAD_SHA,
        'https://mirror-2.example.com/model.gguf': BAD_SHA
      }
    )

    await expect(ensureVerifiedModelCached(manifest, ops)).rejects.toThrow(
      /SHA-256 mismatch/i
    )
    expect(files.has(targetPath)).toBe(false)
    expect(files.has(`${targetPath}.part`)).toBe(false)
  })

  it('removeCachedModel deletes both cached gguf and partial download', async () => {
    const manifest = makeManifest()
    const targetPath = getModelCachePath('file:///app-docs/', manifest)
    const { files, ops } = makeMemoryFileOps({
      [targetPath]: GOOD_SHA,
      [`${targetPath}.part`]: BAD_SHA
    })

    await removeCachedModel(manifest, ops)
    expect(files.size).toBe(0)
  })
})
