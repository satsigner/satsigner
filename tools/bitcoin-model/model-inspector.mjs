import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

import { inspectGgufHeader } from './gguf-inspector.mjs'
import { formatBytes } from './registry.mjs'

const ggufCache = new Map()

async function readJsonSafe(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'))
  } catch {
    return null
  }
}

async function inspectGgufCached(filePath) {
  try {
    const info = await stat(filePath)
    const key = `${filePath}:${info.mtimeMs}:${info.size}`
    const hit = ggufCache.get(key)
    if (hit) {
      return hit
    }
    const parsed = await inspectGgufHeader(filePath)
    ggufCache.set(key, parsed)
    return parsed
  } catch {
    return null
  }
}

export function normalizeModelKey(name) {
  return String(name || '')
    .replace(/\.gguf$/i, '')
    .replace(/\.manifest\.json$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

async function scanManifests(rootDir) {
  const dir = path.join(rootDir, 'manifests')
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const manifests = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) {
      continue
    }
    const fullPath = path.join(dir, entry.name)
    const data = await readJsonSafe(fullPath)
    if (!data) {
      continue
    }
    const info = await stat(fullPath)
    manifests.push({
      data,
      fileName: entry.name,
      key: normalizeModelKey(data.model_id || entry.name),
      modifiedAt: info.mtime.toISOString(),
      mtimeMs: info.mtimeMs,
      path: fullPath
    })
  }
  return manifests
}

async function scanTrainedLineage(rootDir) {
  const dir = path.join(rootDir, 'models', 'trained')
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const items = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) {
      continue
    }
    const fullPath = path.join(dir, entry.name)
    const [adapterCfg, modelCfg, info] = await Promise.all([
      readJsonSafe(path.join(fullPath, 'adapter_config.json')),
      readJsonSafe(path.join(fullPath, 'config.json')),
      stat(fullPath).catch(() => null)
    ])
    const kind = entry.name.includes('fused')
      ? 'fused'
      : entry.name.includes('dpo')
        ? 'dpo'
        : 'sft'
    items.push({
      adapterConfig: adapterCfg,
      baseModel: adapterCfg?.model || null,
      kind,
      modelConfig: modelCfg,
      modifiedAt: info ? info.mtime.toISOString() : null,
      mtimeMs: info ? info.mtimeMs : 0,
      name: entry.name,
      path: fullPath
    })
  }
  return items.toSorted((a, b) => a.mtimeMs - b.mtimeMs)
}

function derivePrefixFromFinetune(finetuneName) {
  if (!finetuneName) {
    return null
  }
  return String(finetuneName)
    .replace(/-fused$/i, '')
    .trim()
}

function derivePrefixFromModelName(modelName) {
  const lower = String(modelName || '').toLowerCase()
  if (lower.includes('3b')) {
    return '3b-flagship'
  }
  if (lower.includes('1.5b')) {
    return '1.5b-low-ram'
  }
  if (lower.includes('7b')) {
    return '7b'
  }
  return null
}

function buildLineage({ gguf, manifest, model, trainedItems, workspaceModels }) {
  const finetune = gguf?.general?.finetune || null
  const prefix =
    derivePrefixFromFinetune(finetune) || derivePrefixFromModelName(model.name)

  const matchingTrained = prefix
    ? trainedItems.filter(
        (item) =>
          item.name === prefix ||
          item.name.startsWith(`${prefix}-`) ||
          (finetune && item.name === finetune)
      )
    : []

  const sftRuns = matchingTrained.filter((t) => t.kind === 'sft')
  const dpoRuns = matchingTrained.filter((t) => t.kind === 'dpo')
  const fusedRun =
    matchingTrained.find((t) => t.name === finetune) ||
    matchingTrained.find((t) => t.kind === 'fused') ||
    null

  const latestSft = sftRuns.at(-1) || null
  const latestDpo = dpoRuns.at(-1) || null
  const primaryAdapter = latestDpo?.adapterConfig || latestSft?.adapterConfig || null

  const baseModel =
    manifest?.data?.base_model ||
    primaryAdapter?.model ||
    gguf?.general?.basename ||
    null

  const fusedModelEntry = fusedRun
    ? workspaceModels.find(
        (m) => m.stage === 'trained' && m.name === fusedRun.name
      )
    : null

  const steps = []
  if (baseModel) {
    steps.push({
      detail: gguf?.architecture?.name
        ? `${gguf.architecture.name} · ${gguf.paramsHuman}`
        : 'Base weights',
      kind: 'base',
      label: baseModel
    })
  }
  if (latestSft) {
    const cfg = latestSft.adapterConfig
    const detail = cfg
      ? `LoRA r=${cfg.lora_parameters?.rank ?? '?'} · ${cfg.num_layers ?? '?'} layers · ${cfg.iters ?? '?'} iters · lr ${cfg.learning_rate ?? '?'}`
      : `${sftRuns.length} checkpoint${sftRuns.length === 1 ? '' : 's'}`
    steps.push({
      detail,
      kind: 'sft',
      label: latestSft.name,
      runs: sftRuns.map((r) => r.name)
    })
  }
  if (latestDpo) {
    const cfg = latestDpo.adapterConfig
    const detail = cfg
      ? `DPO LoRA r=${cfg.lora_parameters?.rank ?? '?'} · ${cfg.num_layers ?? '?'} layers`
      : 'Preference alignment'
    steps.push({
      detail,
      kind: 'dpo',
      label: latestDpo.name,
      runs: dpoRuns.map((r) => r.name)
    })
  }
  if (fusedRun) {
    steps.push({
      detail: fusedModelEntry
        ? `BF16 safetensors · ${fusedModelEntry.sizeHuman}`
        : 'Merged weights',
      kind: 'fused',
      label: fusedRun.name,
      sizeBytes: fusedModelEntry?.sizeBytes || null
    })
  }
  steps.push({
    detail: [
      model.quantization || gguf?.fileType || 'GGUF',
      model.sizeHuman,
      gguf?.bitsPerWeight ? `${gguf.bitsPerWeight} bpw` : null
    ]
      .filter(Boolean)
      .join(' · '),
    kind: 'quantized',
    label: model.name
  })

  const loraConfig = primaryAdapter
    ? {
        dataPath: primaryAdapter.data || null,
        fineTuneType: primaryAdapter.fine_tune_type || 'lora',
        iters: primaryAdapter.iters ?? null,
        learningRate: primaryAdapter.learning_rate ?? null,
        loraLayers: primaryAdapter.num_layers ?? null,
        maxSeqLength: primaryAdapter.max_seq_length ?? null,
        rank: primaryAdapter.lora_parameters?.rank ?? null,
        scale: primaryAdapter.lora_parameters?.scale ?? null
      }
    : null

  const compressionRatio =
    fusedModelEntry?.sizeBytes && model.sizeBytes > 0
      ? Number((fusedModelEntry.sizeBytes / model.sizeBytes).toFixed(2))
      : null

  return {
    baseModel,
    compressionRatio,
    fusedSizeBytes: fusedModelEntry?.sizeBytes || null,
    fusedSizeHuman: fusedModelEntry?.sizeHuman || null,
    loraConfig,
    prefix,
    steps
  }
}

function buildManifestStatus({ manifest, model }) {
  if (!manifest) {
    return {
      present: false,
      shaMatch: null,
      signatureStatus: 'missing',
      stale: false
    }
  }
  const d = manifest.data
  const modelMtime = model.modifiedAt ? Date.parse(model.modifiedAt) : 0
  const manifestMtime = manifest.mtimeMs || 0
  const sizeMatches =
    typeof d.size_bytes === 'number' ? d.size_bytes === model.sizeBytes : null
  const shaMatch =
    model.sha256 && d.sha256 ? model.sha256 === d.sha256 : null
  const stale =
    sizeMatches === false ||
    shaMatch === false ||
    (modelMtime > 0 && manifestMtime > 0 && modelMtime - manifestMtime > 60_000)

  const signer = d.signature?.signer || ''
  let signatureStatus = 'unsigned'
  if (d.signature?.sig) {
    signatureStatus = /local|dev|00000000/i.test(signer)
      ? 'dev-signed'
      : 'signed'
  }

  return {
    chatTemplate: d.chat_template || null,
    contextLength: d.context_length || null,
    displayName: d.display_name || null,
    fileName: manifest.fileName,
    gbnfGrammar: d.gbnf_grammar || null,
    minRamGb: d.min_ram_gb ?? null,
    modelId: d.model_id || null,
    present: true,
    recommendedRamGb: d.recommended_ram_gb ?? null,
    releasedAt: d.released_at || null,
    sha256: d.sha256 || null,
    shaMatch,
    signatureScheme: d.signature?.scheme || null,
    signatureStatus,
    signer: signer || null,
    sizeBytes: d.size_bytes ?? null,
    sizeMatches,
    stale,
    urls: Array.isArray(d.urls) ? d.urls : []
  }
}

function buildBenchmarkOverlay({ benchmarks, lineage, model }) {
  const list = Array.isArray(benchmarks) ? benchmarks : []
  const matching = list.filter(
    (b) =>
      String(b.modelName || '').toLowerCase() ===
      String(model.name || '').toLowerCase()
  )
  const latest = matching[0] || null

  // Find a comparable base-model benchmark for delta (same parameter tier, e.g. 3b or 1.5b)
  const tierMatch = /(\d+(?:\.\d+)?b)/i.exec(
    lineage.baseModel || model.name || ''
  )
  const tierToken = tierMatch ? tierMatch[1].toLowerCase() : null
  const baseBench = tierToken
    ? list.find((b) => {
        const name = String(b.modelName || '').toLowerCase()
        return (
          name !== String(model.name || '').toLowerCase() &&
          !name.startsWith('satsigner-') &&
          name.includes(tierToken)
        )
      }) || null
    : null

  return {
    baseBenchmark: baseBench
      ? {
          device: baseBench.device,
          intentAccuracyPct: baseBench.intentAccuracyPct ?? null,
          modelName: baseBench.modelName,
          peakRamGb: baseBench.peakRamGb ?? null,
          tokPerSec: baseBench.tokPerSec ?? null
        }
      : null,
    latest: latest
      ? {
          createdAt: latest.createdAt,
          device: latest.device,
          evaluation: latest.evaluation || null,
          intentAccuracyPct: latest.intentAccuracyPct ?? null,
          jsonValidityPct: latest.jsonValidityPct ?? null,
          notes: latest.notes || '',
          peakRamGb: latest.peakRamGb ?? null,
          runtime: latest.runtime || null,
          safetyPassPct: latest.safetyPassPct ?? null,
          tokPerSec: latest.tokPerSec ?? null
        }
      : null,
    runCount: matching.length
  }
}

export async function enrichQuantizedModels({
  benchmarks = [],
  models = [],
  rootDir
}) {
  const [manifests, trainedItems] = await Promise.all([
    scanManifests(rootDir),
    scanTrainedLineage(rootDir)
  ])
  const manifestByKey = new Map(manifests.map((m) => [m.key, m]))

  const enriched = await Promise.all(
    models.map(async (model) => {
      const isWorkspaceGguf =
        model.source === 'workspace' &&
        !model.isDirectory &&
        model.path.endsWith('.gguf')

      if (!isWorkspaceGguf) {
        return model
      }

      const key = normalizeModelKey(model.name)
      const manifest = manifestByKey.get(key) || null
      const gguf = await inspectGgufCached(model.path)
      const lineage = buildLineage({
        gguf,
        manifest,
        model,
        trainedItems,
        workspaceModels: models
      })
      const manifestStatus = buildManifestStatus({ manifest, model })
      const benchmarkOverlay = buildBenchmarkOverlay({
        benchmarks,
        lineage,
        model
      })

      const runtimeRam4kBytes = gguf
        ? model.sizeBytes + (gguf.kvCacheAt4kBytes || 0) + 256 * 1024 * 1024
        : null
      const runtimeRam8kBytes = gguf
        ? model.sizeBytes + (gguf.kvCacheAt8kBytes || 0) + 256 * 1024 * 1024
        : null

      return {
        ...model,
        inspection: {
          benchmarks: benchmarkOverlay,
          gguf,
          lineage,
          manifest: manifestStatus,
          memory: gguf
            ? {
                diskBytes: model.sizeBytes,
                diskHuman: model.sizeHuman,
                kvCacheAt4kBytes: gguf.kvCacheAt4kBytes,
                kvCacheAt4kHuman: formatBytes(gguf.kvCacheAt4kBytes),
                kvCacheAt8kBytes: gguf.kvCacheAt8kBytes,
                kvCacheAt8kHuman: formatBytes(gguf.kvCacheAt8kBytes),
                minRamGb: manifestStatus.minRamGb,
                recommendedRamGb: manifestStatus.recommendedRamGb,
                runtimeRam4kGb: Number(
                  (runtimeRam4kBytes / 1024 ** 3).toFixed(2)
                ),
                runtimeRam8kGb: Number(
                  (runtimeRam8kBytes / 1024 ** 3).toFixed(2)
                )
              }
            : null
        }
      }
    })
  )

  return enriched
}
