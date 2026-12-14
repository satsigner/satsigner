import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { evaluateBenchmarkGates, isValidStatus } from './roadmap.mjs'

export function emptyState() {
  return {
    benchmarks: [],
    datasets: [],
    models: [],
    tasks: {},
    trainingRuns: [],
    version: 1
  }
}

export async function loadState(filePath) {
  try {
    const raw = await readFile(filePath, 'utf8')
    const parsed = JSON.parse(raw)
    return {
      benchmarks: Array.isArray(parsed.benchmarks) ? parsed.benchmarks : [],
      datasets: Array.isArray(parsed.datasets) ? parsed.datasets : [],
      models: Array.isArray(parsed.models) ? parsed.models : [],
      tasks:
        parsed.tasks && typeof parsed.tasks === 'object' ? parsed.tasks : {},
      trainingRuns: Array.isArray(parsed.trainingRuns)
        ? parsed.trainingRuns
        : [],
      version: 1
    }
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return emptyState()
    }
    throw error
  }
}

export async function saveState(filePath, state) {
  await mkdir(path.dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.tmp`
  await writeFile(tempPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  await rename(tempPath, filePath)
}

export function updateTaskState(state, { id, note, status }) {
  if (!id || typeof id !== 'string') {
    throw new Error('task id is required')
  }
  if (status !== undefined && !isValidStatus(status)) {
    throw new Error(`invalid status: ${status}`)
  }
  const existing = state.tasks[id] || { note: '', status: 'todo' }
  const next = {
    note: typeof note === 'string' ? note.trim() : existing.note || '',
    status: status ?? existing.status,
    updatedAt: new Date().toISOString()
  }
  return {
    ...state,
    tasks: {
      ...state.tasks,
      [id]: next
    }
  }
}

function toOptNum(value) {
  if (value === '' || value === null || value === undefined) {
    return null
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function addBenchmarkRun(state, input) {
  const modelName = String(input.modelName || '').trim()
  if (!modelName) {
    throw new Error('modelName is required')
  }
  const entry = {
    createdAt: new Date().toISOString(),
    device: String(input.device || 'Mac M1 Max').trim(),
    id: `bench-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    intentAccuracyPct: toOptNum(input.intentAccuracyPct),
    jsonValidityPct: toOptNum(input.jsonValidityPct),
    modelName,
    notes: String(input.notes || '').trim(),
    peakRamGb: toOptNum(input.peakRamGb),
    quantization: String(input.quantization || 'Q4_K_M').trim(),
    runtime: String(input.runtime || 'llama.cpp').trim(),
    safetyPassPct: toOptNum(input.safetyPassPct),
    tokPerSec: toOptNum(input.tokPerSec)
  }
  const evaluation = evaluateBenchmarkGates(entry)
  const record = { ...entry, evaluation }
  return {
    record,
    state: {
      ...state,
      benchmarks: [record, ...state.benchmarks]
    }
  }
}

export function deleteBenchmarkRun(state, id) {
  return {
    ...state,
    benchmarks: state.benchmarks.filter((item) => item.id !== id)
  }
}

export function addTrainingRun(state, input) {
  const name = String(input.name || '').trim()
  const baseModel = String(input.baseModel || '').trim()
  if (!name || !baseModel) {
    throw new Error('name and baseModel are required')
  }
  const record = {
    baseModel,
    createdAt: new Date().toISOString(),
    dataset: String(input.dataset || '').trim(),
    epochs: Number(input.epochs) || 3,
    finalLoss:
      input.finalLoss === '' || input.finalLoss === undefined
        ? null
        : Number(input.finalLoss),
    host: String(input.host || 'MacBook M1 Max').trim(),
    id: `train-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    loraRank: Number(input.loraRank) || 16,
    method: String(input.method || 'MLX QLoRA SFT').trim(),
    name,
    notes: String(input.notes || '').trim(),
    outputPath: String(input.outputPath || '').trim(),
    status: String(input.status || 'planned').trim()
  }
  return {
    record,
    state: {
      ...state,
      trainingRuns: [record, ...state.trainingRuns]
    }
  }
}

export function deleteTrainingRun(state, id) {
  return {
    ...state,
    trainingRuns: state.trainingRuns.filter((item) => item.id !== id)
  }
}

export function addDatasetEntry(state, input) {
  const name = String(input.name || '').trim()
  if (!name) {
    throw new Error('dataset name is required')
  }
  const record = {
    category: String(input.category || 'wallet_tool_calling').trim(),
    createdAt: new Date().toISOString(),
    examples: Number(input.examples) || 0,
    id: `ds-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: String(input.kind || 'training').trim(),
    name,
    notes: String(input.notes || '').trim(),
    sourceUrl: String(input.sourceUrl || '').trim(),
    verified: Boolean(input.verified)
  }
  return {
    record,
    state: {
      ...state,
      datasets: [record, ...state.datasets]
    }
  }
}

export function deleteDatasetEntry(state, id) {
  return {
    ...state,
    datasets: state.datasets.filter((item) => item.id !== id)
  }
}

export function upsertModelNote(state, input) {
  const id = String(input.id || '').trim()
  if (!id) {
    throw new Error('model id is required')
  }
  const existing = state.models.find((item) => item.id === id)
  const record = {
    ...existing,
    id,
    notes:
      typeof input.notes === 'string'
        ? input.notes.trim()
        : existing?.notes || '',
    sha256:
      typeof input.sha256 === 'string'
        ? input.sha256.trim()
        : existing?.sha256 || '',
    stage:
      typeof input.stage === 'string'
        ? input.stage.trim()
        : existing?.stage || 'base',
    updatedAt: new Date().toISOString()
  }
  const rest = state.models.filter((item) => item.id !== id)
  return {
    record,
    state: {
      ...state,
      models: [record, ...rest]
    }
  }
}
