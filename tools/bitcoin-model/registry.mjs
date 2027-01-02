import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

import { DATASET_TARGETS } from './roadmap.mjs'

export const MODEL_STAGES = ['base', 'pretrained', 'trained', 'quantized']
export const MODEL_EXTENSIONS = new Set([
  '.gguf',
  '.safetensors',
  '.bin',
  '.npz',
  '.pt',
  '.pth'
])
export const DATASET_EXTENSIONS = new Set([
  '.jsonl',
  '.json',
  '.parquet',
  '.csv',
  '.txt',
  '.md'
])

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '0 B'
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let idx = 0
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024
    idx += 1
  }
  const fixed = value >= 100 || idx === 0 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(fixed)} ${units[idx]}`
}

export function inferQuantization(name) {
  const match =
    /(Q[2-8]_[01K](?:_[SML])?|IQ[1-4]_(?:XXS|XS|S|M|NL)|FP16|BF16|F16|F32|4bit|8bit)/i.exec(
      String(name || '')
    )
  return match ? match[1].toUpperCase() : ''
}

export function inferFormat(name) {
  const ext = path.extname(String(name || '')).toLowerCase()
  if (ext === '.gguf') {
    return 'GGUF'
  }
  if (ext === '.safetensors') {
    return 'safetensors'
  }
  if (ext === '.npz') {
    return 'MLX npz'
  }
  if (ext === '.bin' || ext === '.pt' || ext === '.pth') {
    return 'PyTorch'
  }
  return 'directory'
}

export async function ensureWorkspaceLayout(rootDir) {
  const dirs = [
    path.join(rootDir, 'models', 'base'),
    path.join(rootDir, 'models', 'pretrained'),
    path.join(rootDir, 'models', 'trained'),
    path.join(rootDir, 'models', 'quantized'),
    path.join(rootDir, 'datasets', 'raw'),
    path.join(rootDir, 'datasets', 'training'),
    path.join(rootDir, 'datasets', 'evals'),
    path.join(rootDir, 'manifests')
  ]
  await Promise.all(dirs.map((dir) => mkdir(dir, { recursive: true })))
  return dirs
}

async function dirStats(dirPath, maxDepth = 4) {
  let bytes = 0
  let files = 0
  let newestMs = 0
  const formats = new Set()

  async function walk(current, depth) {
    if (depth > maxDepth) {
      return
    }
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue
      }
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        await walk(full, depth + 1)
      } else if (entry.isFile()) {
        try {
          const info = await stat(full)
          bytes += info.size
          files += 1
          if (info.mtimeMs > newestMs) {
            newestMs = info.mtimeMs
          }
          const ext = path.extname(entry.name).toLowerCase()
          if (MODEL_EXTENSIONS.has(ext)) {
            formats.add(inferFormat(entry.name))
          }
        } catch {
          // ignore disappearing file
        }
      }
    }
  }

  await walk(dirPath, 0)
  return {
    bytes,
    files,
    format: formats.size > 0 ? [...formats].join(', ') : 'directory',
    modifiedAt: newestMs > 0 ? new Date(newestMs).toISOString() : null
  }
}

export async function scanModelDirectory(rootDir) {
  const results = []
  for (const stage of MODEL_STAGES) {
    const stageDir = path.join(rootDir, 'models', stage)
    let entries
    try {
      entries = await readdir(stageDir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue
      }
      const fullPath = path.join(stageDir, entry.name)
      if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase()
        if (!MODEL_EXTENSIONS.has(ext)) {
          continue
        }
        const info = await stat(fullPath)
        results.push({
          format: inferFormat(entry.name),
          id: `${stage}:${entry.name}`,
          isDirectory: false,
          modifiedAt: info.mtime.toISOString(),
          name: entry.name,
          path: fullPath,
          quantization: inferQuantization(entry.name),
          sizeBytes: info.size,
          sizeHuman: formatBytes(info.size),
          source: 'workspace',
          stage
        })
      } else if (entry.isDirectory()) {
        const stats = await dirStats(fullPath)
        results.push({
          fileCount: stats.files,
          format: stats.format,
          id: `${stage}:${entry.name}`,
          isDirectory: true,
          modifiedAt: stats.modifiedAt,
          name: entry.name,
          path: fullPath,
          quantization: inferQuantization(entry.name),
          sizeBytes: stats.bytes,
          sizeHuman: formatBytes(stats.bytes),
          source: 'workspace',
          stage
        })
      }
    }
  }
  return results.toSorted((a, b) => b.sizeBytes - a.sizeBytes)
}

export async function scanHuggingFaceCache(hfCacheDir) {
  let entries
  try {
    entries = await readdir(hfCacheDir, { withFileTypes: true })
  } catch {
    return []
  }
  const items = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('models--')) {
      continue
    }
    const repoId = entry.name.slice('models--'.length).replaceAll('--', '/')
    const fullPath = path.join(hfCacheDir, entry.name)
    const stats = await dirStats(fullPath, 3)
    items.push({
      fileCount: stats.files,
      format: stats.format,
      id: `hf:${repoId}`,
      isDirectory: true,
      modifiedAt: stats.modifiedAt,
      name: repoId,
      path: fullPath,
      quantization: inferQuantization(repoId),
      sizeBytes: stats.bytes,
      sizeHuman: formatBytes(stats.bytes),
      source: 'hf-cache',
      stage: 'base'
    })
  }
  return items.toSorted((a, b) => b.sizeBytes - a.sizeBytes)
}

export function classifyDatasetCategory(filename) {
  const lower = String(filename || '').toLowerCase()
  if (lower.includes('tool') || lower.includes('wallet')) {
    return 'wallet_tool_calling'
  }
  if (
    lower.includes('psbt') ||
    lower.includes('descriptor') ||
    lower.includes('miniscript')
  ) {
    return 'psbt_descriptor'
  }
  if (
    lower.includes('chain') ||
    lower.includes('kyt') ||
    lower.includes('forensic')
  ) {
    return 'chain_analysis'
  }
  if (
    lower.includes('privacy') ||
    lower.includes('utxo') ||
    lower.includes('coin')
  ) {
    return 'utxo_privacy'
  }
  if (
    lower.includes('adversarial') ||
    lower.includes('refusal') ||
    lower.includes('inject') ||
    lower.includes('safety')
  ) {
    return 'adversarial_refusal'
  }
  if (lower.includes('qa') || lower.includes('bip') || lower.includes('l2')) {
    return 'bitcoin_qa'
  }
  return 'uncategorized'
}

async function countJsonlLines(filePath, sizeBytes) {
  // Cap full line-counting at 64 MB so UI refreshes stay snappy on huge corpora
  if (sizeBytes > 64 * 1024 * 1024) {
    return null
  }
  try {
    const text = await readFile(filePath, 'utf8')
    let count = 0
    for (const line of text.split('\n')) {
      if (line.trim().length > 0) {
        count += 1
      }
    }
    return count
  } catch {
    return null
  }
}

export async function scanDatasets(rootDir, repoEvalsDir = null) {
  const buckets = [
    { dir: path.join(rootDir, 'datasets', 'raw'), kind: 'raw' },
    { dir: path.join(rootDir, 'datasets', 'training'), kind: 'training' },
    { dir: path.join(rootDir, 'datasets', 'evals'), kind: 'eval' }
  ]
  if (repoEvalsDir) {
    buckets.push({ dir: repoEvalsDir, kind: 'eval-golden' })
  }

  const files = []
  for (const bucket of buckets) {
    let entries
    try {
      entries = await readdir(bucket.dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith('.')) {
        continue
      }
      const ext = path.extname(entry.name).toLowerCase()
      if (!DATASET_EXTENSIONS.has(ext)) {
        continue
      }
      const fullPath = path.join(bucket.dir, entry.name)
      const info = await stat(fullPath)
      const examples =
        ext === '.jsonl' ? await countJsonlLines(fullPath, info.size) : null
      files.push({
        category: classifyDatasetCategory(entry.name),
        examples,
        ext,
        id: `${bucket.kind}:${entry.name}`,
        kind: bucket.kind,
        modifiedAt: info.mtime.toISOString(),
        name: entry.name,
        path: fullPath,
        sizeBytes: info.size,
        sizeHuman: formatBytes(info.size)
      })
    }
  }

  const categoryTotals = new Map()
  for (const target of DATASET_TARGETS) {
    categoryTotals.set(target.id, 0)
  }
  for (const file of files) {
    if (file.kind === 'training' && typeof file.examples === 'number') {
      const prev = categoryTotals.get(file.category) || 0
      categoryTotals.set(file.category, prev + file.examples)
    }
  }

  const coverage = DATASET_TARGETS.map((target) => {
    const actualExamples = categoryTotals.get(target.id) || 0
    return {
      ...target,
      actualExamples,
      pct: Math.min(
        100,
        Math.round((actualExamples / target.targetExamples) * 100)
      )
    }
  })

  let totalTrainingExamples = 0
  for (const item of coverage) {
    totalTrainingExamples += item.actualExamples
  }

  return {
    coverage,
    files: files.toSorted((a, b) => b.sizeBytes - a.sizeBytes),
    totalTrainingExamples
  }
}

export function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}
