/**
 * On-demand GGUF model downloader & cache manager with mandatory SHA-256
 * verification against `model-manifest.json`.
 *
 * Downloads into an atomic `.part` file first, verifies the SHA-256 digest
 * before moving into the cache, and deletes corrupt artifacts on mismatch.
 */

import * as FileSystem from 'expo-file-system/legacy'

import {
  validateManifestBasic,
  verifyManifestSha256
} from '@/api/localLlmRuntime'
import type { ModelManifest } from '@/api/localLlmRuntime'
import { sanitizeFilenamePart } from '@/utils/safePath'

const MODELS_SUBDIR = 'satsigner-models'

export type ModelDownloadProgress = {
  bytesWritten: number
  totalBytes: number
  fraction: number
}

export type ModelFileOps = {
  cacheRoot: string
  ensureDir: (dirUri: string) => Promise<void>
  exists: (fileUri: string) => Promise<boolean>
  deleteFile: (fileUri: string) => Promise<void>
  moveFile: (fromUri: string, toUri: string) => Promise<void>
  downloadToFile: (
    url: string,
    destUri: string,
    onProgress?: (progress: ModelDownloadProgress) => void
  ) => Promise<void>
  hashFileSha256: (fileUri: string) => Promise<string>
}

export type EnsureModelResult = {
  modelPath: string
  sha256: string
  fromCache: boolean
  downloadedFrom: string | null
}

function normalizeDir(dir: string): string {
  return dir.endsWith('/') ? dir : `${dir}/`
}

export function getModelCachePath(
  cacheRoot: string,
  manifest: Pick<ModelManifest, 'model_id' | 'quantization'>
): string {
  const safeId = sanitizeFilenamePart(manifest.model_id, 'model')
  const safeQuant = sanitizeFilenamePart(manifest.quantization, 'q4km')
  return `${normalizeDir(cacheRoot)}${MODELS_SUBDIR}/${safeId}-${safeQuant}.gguf`
}

export function createExpoModelFileOps(): ModelFileOps {
  const baseDir = FileSystem.documentDirectory ?? FileSystem.cacheDirectory
  if (!baseDir) {
    throw new Error('Expo FileSystem has no writable directory available')
  }

  return {
    cacheRoot: baseDir,
    async deleteFile(fileUri: string) {
      await FileSystem.deleteAsync(fileUri, { idempotent: true })
    },
    async downloadToFile(url, destUri, onProgress) {
      const downloadResumable = FileSystem.createDownloadResumable(
        url,
        destUri,
        {},
        onProgress
          ? (data) => {
              const total = data.totalBytesExpectedToWrite
              const written = data.totalBytesWritten
              onProgress({
                bytesWritten: written,
                fraction: total > 0 ? Math.min(1, written / total) : 0,
                totalBytes: total
              })
            }
          : undefined
      )
      const result = await downloadResumable.downloadAsync()
      if (!result || result.status < 200 || result.status >= 300) {
        throw new Error(
          `Model download failed (${result?.status ?? 'no response'}) from ${url}`
        )
      }
    },
    async ensureDir(dirUri: string) {
      const info = await FileSystem.getInfoAsync(dirUri)
      if (!info.exists) {
        await FileSystem.makeDirectoryAsync(dirUri, { intermediates: true })
      }
    },
    async exists(fileUri: string) {
      const info = await FileSystem.getInfoAsync(fileUri)
      return info.exists
    },
    async hashFileSha256(fileUri: string) {
      // expo-file-system/legacy getInfoAsync only exposes md5, so callers on
      // native should inject a streaming QuickCrypto/native SHA-256 hasher
      // when verifying multi-GB GGUFs. Fallback hashes the file via fetch+crypto.
      const QuickCrypto = await import('react-native-quick-crypto')
      const base64 = await FileSystem.readAsStringAsync(fileUri, {
        encoding: FileSystem.EncodingType.Base64
      })
      const hash = QuickCrypto.default.createHash('sha256')
      hash.update(Buffer.from(base64, 'base64'))
      return hash.digest('hex')
    },
    async moveFile(fromUri: string, toUri: string) {
      await FileSystem.deleteAsync(toUri, { idempotent: true })
      await FileSystem.moveAsync({ from: fromUri, to: toUri })
    }
  }
}

export async function ensureVerifiedModelCached(
  manifest: ModelManifest,
  ops: ModelFileOps,
  onProgress?: (progress: ModelDownloadProgress) => void
): Promise<EnsureModelResult> {
  const validation = validateManifestBasic(manifest)
  if (!validation.ok) {
    throw new Error(`Invalid model manifest: ${validation.errors.join('; ')}`)
  }

  const targetDir = `${normalizeDir(ops.cacheRoot)}${MODELS_SUBDIR}/`
  await ops.ensureDir(targetDir)

  const targetPath = getModelCachePath(ops.cacheRoot, manifest)
  if (await ops.exists(targetPath)) {
    const cachedSha = await ops.hashFileSha256(targetPath)
    const check = verifyManifestSha256(manifest.sha256, cachedSha)
    if (check.ok) {
      return {
        downloadedFrom: null,
        fromCache: true,
        modelPath: targetPath,
        sha256: manifest.sha256
      }
    }
    // Cached file is corrupted or tampered — remove before re-downloading.
    await ops.deleteFile(targetPath)
  }

  const partPath = `${targetPath}.part`
  const failures: string[] = []

  for (const url of manifest.urls) {
    try {
      await ops.deleteFile(partPath)
      await ops.downloadToFile(url, partPath, onProgress)
      const actualSha = await ops.hashFileSha256(partPath)
      const check = verifyManifestSha256(manifest.sha256, actualSha)
      if (!check.ok) {
        await ops.deleteFile(partPath)
        throw new Error(check.reason ?? 'SHA-256 mismatch')
      }
      await ops.moveFile(partPath, targetPath)
      return {
        downloadedFrom: url,
        fromCache: false,
        modelPath: targetPath,
        sha256: manifest.sha256
      }
    } catch (error) {
      await ops.deleteFile(partPath)
      failures.push(
        `${url}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  throw new Error(
    `Failed to download & verify ${manifest.model_id}: ${failures.join(' | ')}`
  )
}

export async function removeCachedModel(
  manifest: Pick<ModelManifest, 'model_id' | 'quantization'>,
  ops: Pick<ModelFileOps, 'cacheRoot' | 'deleteFile'>
): Promise<void> {
  const targetPath = getModelCachePath(ops.cacheRoot, manifest)
  await ops.deleteFile(targetPath)
  await ops.deleteFile(`${targetPath}.part`)
}
