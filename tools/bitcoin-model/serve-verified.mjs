#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { startVerifiedLlamaServer } from './llama-server-runner.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_GRAMMAR = path.resolve(
  HERE,
  '../../packages/bitcoin-agent/spec/tool-call.gbnf'
)

function parseArgs(argv) {
  const opts = {
    host: '127.0.0.1',
    port: 4719,
    prompt: null,
    useGrammar: false
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--manifest') {
      opts.manifestPath = argv[++i]
    } else if (arg === '--model') {
      opts.modelPath = argv[++i]
    } else if (arg === '--port') {
      opts.port = Number(argv[++i])
    } else if (arg === '--host') {
      opts.host = argv[++i]
    } else if (arg === '--prompt') {
      opts.prompt = argv[++i]
    } else if (arg === '--grammar') {
      opts.useGrammar = true
    } else if (arg === '--gpu-layers') {
      opts.gpuLayers = Number(argv[++i])
    } else if (arg === '--threads') {
      opts.threads = Number(argv[++i])
    }
  }
  return opts
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.manifestPath || !opts.modelPath) {
    process.stderr.write(
      'Usage: node serve-verified.mjs --manifest <manifest.json> --model <model.gguf> [--port 4719] [--prompt "..."] [--grammar]\n'
    )
    process.exit(1)
  }

  const server = await startVerifiedLlamaServer({
    gpuLayers: opts.gpuLayers,
    host: opts.host,
    manifestPath: opts.manifestPath,
    modelPath: opts.modelPath,
    onLog: (line) => process.stderr.write(line),
    port: opts.port,
    threads: opts.threads
  })

  process.stdout.write(
    `Verified ${server.manifest.model_id} (sha256=${server.sha256.slice(0, 12)}…) listening on ${server.baseUrl}\n`
  )

  if (opts.prompt) {
    try {
      const grammar = opts.useGrammar
        ? await readFile(DEFAULT_GRAMMAR, 'utf8')
        : undefined
      const result = await server.chatCompletion({
        grammar,
        messages: [{ content: opts.prompt, role: 'user' }]
      })
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    } finally {
      await server.stop()
    }
    return
  }

  const shutdown = async () => {
    await server.stop()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((error) => {
  process.stderr.write(
    `Error: ${error instanceof Error ? error.message : String(error)}\n`
  )
  process.exit(1)
})
