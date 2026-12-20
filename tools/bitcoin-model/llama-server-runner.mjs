import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { access, readFile } from 'node:fs/promises'
import path from 'node:path'

import {
  validateModelManifest,
  verifyArtifactDigest
} from '../../packages/bitcoin-agent/src/manifest.mjs'

export const DEFAULT_SERVER_HOST = '127.0.0.1'
export const DEFAULT_SERVER_PORT = 4719
export const DEFAULT_HEALTH_TIMEOUT_MS = 30_000
export const DEFAULT_HEALTH_POLL_MS = 250

export async function sha256FileStream(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export async function loadAndVerifyManifest({
  manifestPath,
  modelPath,
  hashFile = sha256FileStream
}) {
  if (!manifestPath) {
    throw new Error('manifestPath is required')
  }
  if (!modelPath) {
    throw new Error('modelPath is required')
  }

  const raw = await readFile(manifestPath, 'utf8')
  const manifest = JSON.parse(raw)
  const validation = validateModelManifest(manifest)
  if (!validation.ok) {
    throw new Error(
      `Invalid model manifest (${manifestPath}): ${validation.errors.join('; ')}`
    )
  }

  await access(modelPath)
  const actualSha256 = await hashFile(modelPath)
  const verification = verifyArtifactDigest(manifest, actualSha256)
  if (!verification.ok) {
    throw new Error(
      `${verification.reason} (expected ${verification.expected}, got ${verification.actual ?? 'invalid'})`
    )
  }

  return {
    actualSha256: verification.actual,
    manifest,
    modelPath: path.resolve(modelPath)
  }
}

export function buildLlamaServerArgs({
  modelPath,
  manifest,
  host = DEFAULT_SERVER_HOST,
  port = DEFAULT_SERVER_PORT,
  threads,
  gpuLayers = 99
}) {
  const args = [
    '--model',
    modelPath,
    '--host',
    host,
    '--port',
    String(port),
    '--ctx-size',
    String(manifest.context_length),
    '--n-gpu-layers',
    String(gpuLayers)
  ]
  if (typeof threads === 'number' && Number.isInteger(threads) && threads > 0) {
    args.push('--threads', String(threads))
  }
  return args
}

export async function waitForServerHealth({
  baseUrl,
  timeoutMs = DEFAULT_HEALTH_TIMEOUT_MS,
  pollMs = DEFAULT_HEALTH_POLL_MS,
  fetchImpl = fetch
}) {
  const deadline = Date.now() + timeoutMs
  let lastError = 'server did not respond'

  while (Date.now() < deadline) {
    try {
      const response = await fetchImpl(`${baseUrl}/health`)
      if (response.ok) {
        const payload = await response.json().catch(() => ({}))
        if (payload.status === 'ok' || !payload.status) {
          return { ok: true, status: payload.status || 'ok' }
        }
        lastError = `health status: ${payload.status}`
      } else {
        lastError = `HTTP ${response.status}`
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs))
  }

  throw new Error(
    `Timed out waiting for llama-server at ${baseUrl}/health (${lastError})`
  )
}

export async function startVerifiedLlamaServer({
  manifestPath,
  modelPath,
  host = DEFAULT_SERVER_HOST,
  port = DEFAULT_SERVER_PORT,
  threads,
  gpuLayers = 99,
  serverBin = 'llama-server',
  timeoutMs = DEFAULT_HEALTH_TIMEOUT_MS,
  spawnImpl = spawn,
  fetchImpl = fetch,
  hashFile = sha256FileStream,
  onLog
}) {
  const verified = await loadAndVerifyManifest({
    hashFile,
    manifestPath,
    modelPath
  })

  const args = buildLlamaServerArgs({
    gpuLayers,
    host,
    manifest: verified.manifest,
    modelPath: verified.modelPath,
    port,
    threads
  })
  const baseUrl = `http://${host}:${port}`

  const proc = spawnImpl(serverBin, args, {
    stdio: ['ignore', 'pipe', 'pipe']
  })

  let exited = false
  let exitCode = null
  proc.on('exit', (code) => {
    exited = true
    exitCode = code
  })

  if (onLog) {
    proc.stdout?.on('data', (chunk) => onLog(chunk.toString()))
    proc.stderr?.on('data', (chunk) => onLog(chunk.toString()))
  }

  try {
    await waitForServerHealth({
      baseUrl,
      fetchImpl,
      timeoutMs
    })
  } catch (error) {
    if (!exited) {
      proc.kill('SIGTERM')
    }
    throw new Error(
      `Failed to start ${serverBin} (exit=${exitCode}): ${error instanceof Error ? error.message : String(error)}`
    )
  }

  return {
    args,
    baseUrl,
    manifest: verified.manifest,
    modelPath: verified.modelPath,
    pid: proc.pid,
    sha256: verified.actualSha256,
    async chatCompletion({
      messages,
      grammar,
      maxTokens = 256,
      temperature = 0
    }) {
      const body = {
        max_tokens: maxTokens,
        messages,
        model: verified.manifest.model_id,
        temperature
      }
      if (grammar) {
        body.grammar = grammar
      }
      const response = await fetchImpl(`${baseUrl}/v1/chat/completions`, {
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
        method: 'POST'
      })
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        throw new Error(
          `llama-server completion failed (${response.status}): ${text}`
        )
      }
      return response.json()
    },
    stop() {
      return new Promise((resolve) => {
        if (exited) {
          resolve()
          return
        }
        proc.once('close', () => resolve())
        proc.kill('SIGTERM')
      })
    }
  }
}
