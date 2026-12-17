import { spawn } from 'node:child_process'
import { readFile, rm, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { collectDiagnostics } from './diagnostics.mjs'
import { enrichQuantizedModels } from './model-inspector.mjs'
import { stopProcessGroup } from './process-group.mjs'
import {
  MODEL_STAGES,
  ensureWorkspaceLayout,
  scanDatasets,
  scanHuggingFaceCache,
  scanModelDirectory,
  sha256File
} from './registry.mjs'
import {
  DATASET_TARGETS,
  EVAL_GATES,
  MODEL_TIERS,
  SECURITY_INVARIANTS,
  summarizeRoadmap
} from './roadmap.mjs'
import { executeAgentToolCall } from './sandbox-executor.mjs'
import {
  DEFAULT_SIGNET_ELECTRUM_URL,
  syncSampleAccountFromElectrum
} from './signet-electrum.mjs'
import {
  addBenchmarkRun,
  addDatasetEntry,
  addTrainingRun,
  deleteBenchmarkRun,
  deleteDatasetEntry,
  deleteTrainingRun,
  loadState,
  saveState,
  updateTaskState,
  upsertModelNote
} from './state.mjs'
import {
  SAMPLE_SIGNET_ACCOUNT,
  TEST_PRESETS,
  buildChatMessages,
  buildTestPrompt,
  inspectModelResponse
} from './test-sandbox.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../..')
const require = createRequire(import.meta.url)
const { version: TOOL_VERSION } = require('./package.json')
const PAGE = path.join(HERE, 'public', 'index.html')
const LOGO = path.join(REPO_ROOT, 'apps', 'mobile', 'assets', 'logo.png')
const REPO_EVALS_DIR = path.join(HERE, 'evals')

const HOST = '127.0.0.1'
const PORT = Number(process.env.SATSIGNER_MODEL_PORT || 4718)
const WORKSPACE_ROOT =
  process.env.SATSIGNER_MODEL_DIR ||
  path.join(os.homedir(), '.cache', 'satsigner-models')
const STATE_FILE = path.join(WORKSPACE_ROOT, 'tracker-state.json')
const HF_CACHE_DIR =
  process.env.HF_HUB_CACHE ||
  path.join(os.homedir(), '.cache', 'huggingface', 'hub')
const GBNF_GRAMMAR_PATH = path.resolve(
  REPO_ROOT,
  'packages/bitcoin-agent/spec/tool-call.gbnf'
)

export function extractLlamaCliReply(stdout, userPrompt) {
  let text = String(stdout || '')
  // Strip llama.cpp banner up to the echoed user prompt (which llama-cli may truncate with "... (truncated)")
  const promptNeedle = String(userPrompt || '').trim()
  if (promptNeedle) {
    const idx = text.lastIndexOf(promptNeedle)
    if (idx !== -1) {
      text = text.slice(idx + promptNeedle.length)
    } else {
      const truncIdx = text.lastIndexOf('... (truncated)')
      if (truncIdx !== -1) {
        text = text.slice(truncIdx + '... (truncated)'.length)
      } else {
        const lastLine = promptNeedle.split('\n').at(-1)?.trim() || ''
        const lineIdx = lastLine ? text.lastIndexOf(lastLine) : -1
        if (lineIdx !== -1) {
          text = text.slice(lineIdx + lastLine.length)
        }
      }
    }
  }
  // Strip trailing timing & Exiting footer
  text = text.replace(/\n*\[\s*Prompt:[\s\S]*$/i, '')
  text = text.replace(/\n*Exiting\.\.\.\s*$/i, '')
  text = text.replace(/\[end of text\]\s*$/i, '')
  return text.trim()
}

const MAX_BODY = 32 * 1024

const listeners = new Set()
let child = null
let job = null
let liveSignetAccount = null
let liveSignetUrl = DEFAULT_SIGNET_ELECTRUM_URL

function send(res, status, body, type = 'application/json') {
  const payload = typeof body === 'string' ? body : JSON.stringify(body)
  res.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': type
  })
  res.end(payload)
}

function classifyLogLine(line) {
  if (/^(error:|fatal:|traceback)/i.test(line)) {
    return 'error'
  }
  if (/^(done|pass|verified|saved)/i.test(line)) {
    return 'success'
  }
  if (line.startsWith('$ ')) {
    return 'milestone'
  }
  return 'detail'
}

function log(line) {
  const text = line.endsWith('\n') ? line : `${line}\n`
  process.stdout.write(text)
  for (const entry of text.slice(0, -1).split('\n')) {
    const message = JSON.stringify({
      kind: classifyLogLine(entry),
      text: entry
    })
    for (const listener of listeners) {
      listener.write(`data: ${message}\n\n`)
    }
  }
}

function isTrustedLocalRequest(req) {
  const origin = req.headers.origin || ''
  if (!origin) {
    return true
  }
  return (
    origin === `http://${HOST}:${PORT}` || origin === `http://localhost:${PORT}`
  )
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (!text) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('invalid json'))
      }
    })
    req.on('error', reject)
  })
}

function runCommand(command, args, cwd = WORKSPACE_ROOT) {
  return new Promise((resolve, reject) => {
    if (job?.cancelled) {
      reject(new Error('cancelled'))
      return
    }
    const commandLine = `${command} ${args.join(' ')}`
    log(`$ ${commandLine}`)
    const proc = spawn(command, args, {
      cwd,
      detached: true,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    child = proc
    if (job) {
      job.command = commandLine
    }
    let outBuf = ''
    let errBuf = ''
    const flushLines = (chunk, isErr) => {
      const next = (isErr ? errBuf : outBuf) + chunk.toString('utf8')
      const parts = next.split(/\r?\n/)
      const remainder = parts.pop() || ''
      if (isErr) {
        errBuf = remainder
      } else {
        outBuf = remainder
      }
      for (const line of parts) {
        if (line.length > 0) {
          log(line)
        }
      }
    }
    proc.stdout.on('data', (chunk) => flushLines(chunk, false))
    proc.stderr.on('data', (chunk) => flushLines(chunk, true))
    proc.on('error', (error) => {
      if (child === proc) {
        child = null
      }
      reject(error)
    })
    proc.on('close', (code) => {
      if (outBuf) {
        log(outBuf)
      }
      if (errBuf) {
        log(errBuf)
      }
      if (child === proc) {
        child = null
      }
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(`${command} exited with code ${code}`))
      }
    })
  })
}

function cancelJob() {
  if (!job || job.cancelled) {
    return false
  }
  job.cancelled = true
  if (child) {
    stopProcessGroup(child)
  }
  log('cancelling current job...')
  return true
}

function startJob(name, action) {
  if (job) {
    return false
  }
  job = {
    action: name,
    cancelled: false,
    command: '',
    startedAt: Date.now()
  }
  void (async () => {
    try {
      await action()
      log(`done: ${name}`)
    } catch (error) {
      log(job?.cancelled ? `cancelled: ${name}` : `error: ${error.message}`)
    } finally {
      job = null
    }
  })()
  return true
}

function jobStatus() {
  if (!job) {
    return null
  }
  return {
    action: job.action,
    cancelled: job.cancelled,
    command: job.command,
    startedAt: job.startedAt
  }
}

function isSafeRepoId(repoId) {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoId)
}

function isSafeFilename(name) {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    !name.includes('..') &&
    !name.startsWith('/') &&
    /^[A-Za-z0-9_./-]+$/.test(name)
  )
}

function isInsideWorkspace(targetPath) {
  const resolved = path.resolve(targetPath)
  const root = path.resolve(WORKSPACE_ROOT)
  return resolved === root || resolved.startsWith(`${root}${path.sep}`)
}

async function buildDashboardPayload() {
  await ensureWorkspaceLayout(WORKSPACE_ROOT)
  const [state, workspaceModels, hfModels, datasetScan, diagnostics] =
    await Promise.all([
      loadState(STATE_FILE),
      scanModelDirectory(WORKSPACE_ROOT),
      scanHuggingFaceCache(HF_CACHE_DIR),
      scanDatasets(WORKSPACE_ROOT, REPO_EVALS_DIR),
      collectDiagnostics(WORKSPACE_ROOT)
    ])

  const notesById = new Map(state.models.map((item) => [item.id, item]))
  const baseModels = [...workspaceModels, ...hfModels].map((item) => {
    const meta = notesById.get(item.id)
    return {
      ...item,
      notes: meta?.notes || '',
      sha256: meta?.sha256 || ''
    }
  })
  const models = await enrichQuantizedModels({
    benchmarks: state.benchmarks,
    models: baseModels,
    rootDir: WORKSPACE_ROOT
  })

  // Combine scanned files with manually registered dataset entries for coverage
  const extraByCategory = new Map()
  for (const ds of state.datasets) {
    if (ds.kind === 'training') {
      extraByCategory.set(
        ds.category,
        (extraByCategory.get(ds.category) || 0) + (Number(ds.examples) || 0)
      )
    }
  }
  const datasetCoverage = datasetScan.coverage.map((item) => {
    const total = item.actualExamples + (extraByCategory.get(item.id) || 0)
    return {
      ...item,
      actualExamples: total,
      pct: Math.min(100, Math.round((total / item.targetExamples) * 100))
    }
  })

  return {
    benchmarks: state.benchmarks,
    datasetTargets: DATASET_TARGETS,
    datasets: {
      coverage: datasetCoverage,
      files: datasetScan.files,
      registered: state.datasets,
      totalTrainingExamples: datasetCoverage.reduce(
        (sum, item) => sum + item.actualExamples,
        0
      )
    },
    diagnostics,
    evalGates: EVAL_GATES,
    job: jobStatus(),
    modelTiers: MODEL_TIERS,
    models,
    roadmap: summarizeRoadmap(state.tasks),
    securityInvariants: SECURITY_INVARIANTS,
    testSandbox: {
      account: liveSignetAccount || SAMPLE_SIGNET_ACCOUNT,
      electrumUrl: liveSignetUrl,
      liveSynced: Boolean(liveSignetAccount),
      presets: TEST_PRESETS
    },
    toolVersion: TOOL_VERSION,
    trainingRuns: state.trainingRuns,
    workspace: {
      hfCacheDir: HF_CACHE_DIR,
      root: WORKSPACE_ROOT,
      stateFile: STATE_FILE
    }
  }
}

async function handleApi(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/events') {
    res.writeHead(200, {
      'cache-control': 'no-store',
      connection: 'keep-alive',
      'content-type': 'text/event-stream'
    })
    res.write('\n')
    listeners.add(res)
    req.on('close', () => listeners.delete(res))
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/dashboard') {
    const payload = await buildDashboardPayload()
    send(res, 200, payload)
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/job') {
    send(res, 200, { job: jobStatus() })
    return
  }

  if (!isTrustedLocalRequest(req)) {
    send(res, 403, { error: 'untrusted origin' })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/job/cancel') {
    send(res, 200, { cancelled: cancelJob() })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/tasks') {
    const body = await readBody(req)
    const state = await loadState(STATE_FILE)
    const next = updateTaskState(state, body)
    await saveState(STATE_FILE, next)
    send(res, 200, { roadmap: summarizeRoadmap(next.tasks) })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/benchmarks') {
    const body = await readBody(req)
    const state = await loadState(STATE_FILE)
    const { record, state: next } = addBenchmarkRun(state, body)
    await saveState(STATE_FILE, next)
    log(`saved benchmark: ${record.modelName} (${record.device})`)
    send(res, 200, { record })
    return
  }

  if (req.method === 'DELETE' && url.pathname.startsWith('/api/benchmarks/')) {
    const id = decodeURIComponent(url.pathname.slice('/api/benchmarks/'.length))
    const state = await loadState(STATE_FILE)
    const next = deleteBenchmarkRun(state, id)
    await saveState(STATE_FILE, next)
    send(res, 200, { ok: true })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/training-runs') {
    const body = await readBody(req)
    const state = await loadState(STATE_FILE)
    const { record, state: next } = addTrainingRun(state, body)
    await saveState(STATE_FILE, next)
    log(`saved training run: ${record.name} (${record.baseModel})`)
    send(res, 200, { record })
    return
  }

  if (
    req.method === 'DELETE' &&
    url.pathname.startsWith('/api/training-runs/')
  ) {
    const id = decodeURIComponent(
      url.pathname.slice('/api/training-runs/'.length)
    )
    const state = await loadState(STATE_FILE)
    const next = deleteTrainingRun(state, id)
    await saveState(STATE_FILE, next)
    send(res, 200, { ok: true })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/datasets') {
    const body = await readBody(req)
    const state = await loadState(STATE_FILE)
    const { record, state: next } = addDatasetEntry(state, body)
    await saveState(STATE_FILE, next)
    log(`registered dataset: ${record.name}`)
    send(res, 200, { record })
    return
  }

  if (req.method === 'DELETE' && url.pathname.startsWith('/api/datasets/')) {
    const id = decodeURIComponent(url.pathname.slice('/api/datasets/'.length))
    const state = await loadState(STATE_FILE)
    const next = deleteDatasetEntry(state, id)
    await saveState(STATE_FILE, next)
    send(res, 200, { ok: true })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/models/note') {
    const body = await readBody(req)
    const state = await loadState(STATE_FILE)
    const { record, state: next } = upsertModelNote(state, body)
    await saveState(STATE_FILE, next)
    send(res, 200, { record })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/models/hash') {
    const body = await readBody(req)
    const targetPath = String(body.path || '')
    const modelId = String(body.id || '')
    if (!targetPath || !isInsideWorkspace(targetPath)) {
      send(res, 400, { error: 'path must be inside workspace' })
      return
    }
    const info = await stat(targetPath)
    if (!info.isFile()) {
      send(res, 400, {
        error: 'SHA-256 hashing is only supported for single files (e.g. GGUF)'
      })
      return
    }
    const started = startJob(
      `sha256:${path.basename(targetPath)}`,
      async () => {
        log(`computing SHA-256 for ${targetPath}...`)
        const digest = await sha256File(targetPath)
        log(`verified sha256: ${digest}`)
        if (modelId) {
          const state = await loadState(STATE_FILE)
          const { state: next } = upsertModelNote(state, {
            id: modelId,
            sha256: digest
          })
          await saveState(STATE_FILE, next)
        }
      }
    )
    if (!started) {
      send(res, 409, { error: 'another job is running' })
      return
    }
    send(res, 202, { ok: true })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/models/download') {
    const body = await readBody(req)
    const repoId = String(body.repoId || '').trim()
    const filename = String(body.filename || '').trim()
    const stage = MODEL_STAGES.includes(body.stage) ? body.stage : 'base'
    if (!isSafeRepoId(repoId)) {
      send(res, 400, { error: 'repoId must look like org/model-name' })
      return
    }
    if (filename && !isSafeFilename(filename)) {
      send(res, 400, { error: 'invalid filename' })
      return
    }
    const diag = await collectDiagnostics(WORKSPACE_ROOT)
    const hfTool = diag.tools.find((item) => item.id === 'hf')
    if (!hfTool?.available || !hfTool.resolvedBin) {
      send(res, 400, {
        error:
          'hf / huggingface-cli not installed. Install with: uv tool install huggingface_hub'
      })
      return
    }
    const folderName = repoId.replace('/', '__')
    const localDir = filename
      ? path.join(WORKSPACE_ROOT, 'models', stage)
      : path.join(WORKSPACE_ROOT, 'models', stage, folderName)
    const args = ['download', repoId]
    if (filename) {
      args.push(filename)
    }
    args.push('--local-dir', localDir)

    const started = startJob(`download:${repoId}`, async () => {
      await ensureWorkspaceLayout(WORKSPACE_ROOT)
      await runCommand(hfTool.resolvedBin, args)
    })
    if (!started) {
      send(res, 409, { error: 'another job is running' })
      return
    }
    send(res, 202, { ok: true })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/models/delete') {
    const body = await readBody(req)
    const targetPath = String(body.path || '')
    if (!targetPath || !isInsideWorkspace(targetPath)) {
      send(res, 400, {
        error: 'can only delete files inside workspace models/'
      })
      return
    }
    const modelsDir = path.resolve(WORKSPACE_ROOT, 'models')
    const resolved = path.resolve(targetPath)
    if (!resolved.startsWith(`${modelsDir}${path.sep}`)) {
      send(res, 400, { error: 'target must be under workspace models/' })
      return
    }
    await rm(resolved, { force: true, recursive: true })
    log(`removed ${resolved}`)
    send(res, 200, { ok: true })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/models/bench') {
    const body = await readBody(req)
    const targetPath = String(body.path || '')
    if (
      !targetPath ||
      !isInsideWorkspace(targetPath) ||
      !targetPath.endsWith('.gguf')
    ) {
      send(res, 400, { error: 'select a .gguf file inside the workspace' })
      return
    }
    const diag = await collectDiagnostics(WORKSPACE_ROOT)
    const benchTool = diag.tools.find((item) => item.id === 'llama-bench')
    if (!benchTool?.available) {
      send(res, 400, {
        error: 'llama-bench not installed. Install with: brew install llama.cpp'
      })
      return
    }
    const started = startJob(`bench:${path.basename(targetPath)}`, async () => {
      await runCommand('llama-bench', [
        '-m',
        targetPath,
        '-p',
        '512',
        '-n',
        '128'
      ])
    })
    if (!started) {
      send(res, 409, { error: 'another job is running' })
      return
    }
    send(res, 202, { ok: true })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/test/sync-signet') {
    const body = await readBody(req)
    const electrumUrl = String(
      body.electrumUrl || liveSignetUrl || DEFAULT_SIGNET_ELECTRUM_URL
    ).trim()
    log(`$ electrum sync ${electrumUrl} (Sample segwit Signet)`)
    try {
      const account = await syncSampleAccountFromElectrum({ electrumUrl })
      liveSignetAccount = account
      liveSignetUrl = electrumUrl
      log(
        `done: synced Signet tip #${account.electrum.blockHeight} · ${account.balanceSats} sats (${account.utxos.length} UTXO${account.utxos.length === 1 ? '' : 's'})`
      )
      send(res, 200, { account, electrumUrl, ok: true })
    } catch (error) {
      log(`error: electrum sync failed: ${error.message}`)
      send(res, 502, { error: error.message })
    }
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/test/chat') {
    const body = await readBody(req)
    const userMessage = String(body.message || '').trim()
    const history = Array.isArray(body.history) ? body.history : []
    const backend = String(body.backend || 'llama-cli')
    const modelPath = String(body.modelPath || '').trim()
    const serverUrl = String(body.serverUrl || 'http://127.0.0.1:8080').trim()
    const maxTokens = Math.min(
      2048,
      Math.max(32, Number(body.maxTokens) || 512)
    )
    const expectJson = Boolean(body.expectJson)
    const useLiveAccount = body.useLiveAccount !== false
    const activeAccount =
      useLiveAccount && liveSignetAccount
        ? liveSignetAccount
        : SAMPLE_SIGNET_ACCOUNT

    if (!userMessage) {
      send(res, 400, { error: 'message is required' })
      return
    }

    const startedAt = Date.now()

    if (backend === 'llama-server') {
      let endpoint
      try {
        const parsed = new URL(serverUrl)
        if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) {
          send(res, 400, {
            error:
              'llama-server URL must point to localhost / 127.0.0.1 (offline invariant)'
          })
          return
        }
        endpoint = `${parsed.origin}/v1/chat/completions`
      } catch {
        send(res, 400, { error: 'invalid llama-server URL' })
        return
      }

      const grammar = expectJson
        ? await readFile(GBNF_GRAMMAR_PATH, 'utf8')
        : undefined
      log(`$ POST ${endpoint} (local llama-server${expectJson ? ', GBNF' : ''})`)
      const upstream = await fetch(endpoint, {
        body: JSON.stringify({
          ...(grammar ? { grammar } : {}),
          max_tokens: maxTokens,
          messages: buildChatMessages({
            account: activeAccount,
            history,
            userMessage
          }),
          model: modelPath || 'local-model',
          temperature: expectJson ? 0 : 0.2
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST'
      })
      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '')
        send(res, 502, {
          error: `llama-server returned HTTP ${upstream.status}: ${errText.slice(0, 200)}`
        })
        return
      }
      const data = await upstream.json()
      const reply = data?.choices?.[0]?.message?.content || ''
      const elapsedMs = Date.now() - startedAt
      const completionTokens = data?.usage?.completion_tokens || null
      const tokPerSec =
        completionTokens && elapsedMs > 0
          ? Math.round((completionTokens / (elapsedMs / 1000)) * 10) / 10
          : null
      const checks = inspectModelResponse(reply, { expectJson })
      const toolResult = executeAgentToolCall(reply, activeAccount)
      log(
        `done: test chat via llama-server (${elapsedMs}ms${tokPerSec ? `, ${tokPerSec} tok/s` : ''}${toolResult ? `, tool=${toolResult.tool}` : ''})`
      )
      send(res, 200, { checks, elapsedMs, reply, tokPerSec, toolResult })
      return
    }

    if (
      !modelPath ||
      !isInsideWorkspace(modelPath) ||
      !modelPath.endsWith('.gguf')
    ) {
      send(res, 400, {
        error:
          'Select a .gguf model in your workspace (or switch backend to llama-server).'
      })
      return
    }
    const diag = await collectDiagnostics(WORKSPACE_ROOT)
    const cliTool = diag.tools.find((item) => item.id === 'llama-cli')
    if (!cliTool?.available) {
      send(res, 400, {
        error: 'llama-cli not installed. Install with: brew install llama.cpp'
      })
      return
    }

    const systemContext = `${buildChatMessages({ account: activeAccount, history: [], userMessage: '' })[0].content}`
    const turnPrompt =
      history.length > 0
        ? `${history
            .slice(-6)
            .map((t) => `${t.role === 'assistant' ? 'Assistant' : 'User'}: ${t.content}`)
            .join('\n')}\nUser: ${userMessage}`
        : userMessage

    const cliArgs = [
      '-m',
      modelPath,
      '-sys',
      systemContext,
      '-p',
      turnPrompt,
      '-n',
      String(maxTokens),
      '--temp',
      expectJson ? '0' : '0.2',
      '--repeat-penalty',
      '1.1',
      '--no-display-prompt',
      '-st',
      '--simple-io',
      '--log-disable'
    ]
    if (expectJson) {
      cliArgs.push('--grammar-file', GBNF_GRAMMAR_PATH)
    }

    log(`$ llama-cli -m ${path.basename(modelPath)} -n ${maxTokens}${expectJson ? ' --grammar-file tool-call.gbnf' : ''}`)

    const rawOut = await new Promise((resolve, reject) => {
      const proc = spawn('llama-cli', cliArgs, {
        cwd: WORKSPACE_ROOT,
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe']
      })
      let out = ''
      let err = ''
      proc.stdout.on('data', (chunk) => {
        out += chunk.toString('utf8')
      })
      proc.stderr.on('data', (chunk) => {
        err += chunk.toString('utf8')
      })
      proc.on('error', reject)
      proc.on('close', (code) => {
        if (code === 0) {
          resolve(out)
        } else {
          reject(
            new Error(
              `llama-cli exited ${code}: ${err.trim().split('\n').slice(-2).join(' ')}`
            )
          )
        }
      })
    })

    const reply = extractLlamaCliReply(rawOut, turnPrompt)

    const elapsedMs = Date.now() - startedAt
    const checks = inspectModelResponse(reply, { expectJson })
    const toolResult = executeAgentToolCall(reply, activeAccount)
    log(
      `done: test chat via llama-cli (${elapsedMs}ms${toolResult ? `, tool=${toolResult.tool}` : ''})`
    )
    send(res, 200, { checks, elapsedMs, reply, tokPerSec: null, toolResult })
    return
  }

  send(res, 404, { error: 'not found' })
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`)
    if (url.pathname === '/' && req.method === 'GET') {
      const html = await readFile(PAGE, 'utf8')
      send(res, 200, html, 'text/html; charset=utf-8')
      return
    }
    if (url.pathname === '/logo.png' && req.method === 'GET') {
      try {
        const png = await readFile(LOGO)
        res.writeHead(200, { 'content-type': 'image/png' })
        res.end(png)
      } catch {
        send(res, 404, 'not found', 'text/plain')
      }
      return
    }
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url)
      return
    }
    send(res, 404, { error: 'not found' })
  } catch (error) {
    send(res, 500, { error: error.message })
  }
})

server.listen(PORT, HOST, async () => {
  await ensureWorkspaceLayout(WORKSPACE_ROOT)
  process.stdout.write(
    `Satsigner Bitcoin Model console listening on http://${HOST}:${PORT}\n`
  )
  process.stdout.write(`Workspace: ${WORKSPACE_ROOT}\n`)
})
