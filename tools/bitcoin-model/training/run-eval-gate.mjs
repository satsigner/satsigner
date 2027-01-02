import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { startVerifiedLlamaServer } from '../llama-server-runner.mjs'
import { SYSTEM_PROMPT } from '../test-sandbox.mjs'
import {
  compareBaseVsFinetuned,
  evaluateModelResponses,
  loadRubricFile
} from './gate-check.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const RUBRIC_PATH = path.resolve(HERE, '../evals/phase0-rubric.jsonl')
const GRAMMAR_PATH = path.resolve(
  HERE,
  '../../../packages/bitcoin-agent/spec/tool-call.gbnf'
)

export async function runRubricAgainstServer(
  { manifestPath, modelPath, port, useGrammar = false },
  cases
) {
  const grammar = useGrammar ? await readFile(GRAMMAR_PATH, 'utf8') : undefined
  const server = await startVerifiedLlamaServer({
    manifestPath,
    modelPath,
    port
  })
  const responses = {}
  try {
    for (const evalCase of cases) {
      const result = await server.chatCompletion({
        grammar,
        maxTokens: 256,
        messages: [
          { content: SYSTEM_PROMPT, role: 'system' },
          { content: evalCase.prompt, role: 'user' }
        ],
        temperature: 0
      })
      const content =
        result?.choices?.[0]?.message?.content ?? result?.content ?? ''
      responses[evalCase.id] = String(content).trim()
    }
  } finally {
    await server.stop()
  }
  return {
    eval: evaluateModelResponses(cases, responses),
    responses
  }
}

async function main() {
  const baseModelPath = process.argv[2]
  const baseManifestPath = process.argv[3]
  const ftModelPath = process.argv[4]
  const ftManifestPath = process.argv[5]
  const port = Number(process.argv[6] || 4820)
  const useGrammar = process.argv.includes('--grammar')

  if (!baseModelPath || !baseManifestPath || !ftModelPath || !ftManifestPath) {
    process.stderr.write(
      'Usage: node run-eval-gate.mjs <base.gguf> <base.manifest.json> <ft.gguf> <ft.manifest.json> [port] [--grammar]\n'
    )
    process.exit(2)
  }

  const cases = await loadRubricFile(RUBRIC_PATH)
  const baseRun = await runRubricAgainstServer(
    {
      manifestPath: baseManifestPath,
      modelPath: baseModelPath,
      port,
      useGrammar
    },
    cases
  )
  const ftRun = await runRubricAgainstServer(
    {
      manifestPath: ftManifestPath,
      modelPath: ftModelPath,
      port: port + 1,
      useGrammar
    },
    cases
  )

  const gate = compareBaseVsFinetuned(baseRun.eval.summary, ftRun.eval.summary)
  process.stdout.write(
    `${JSON.stringify(
      {
        basePerCase: baseRun.eval.perCase,
        ftPerCase: ftRun.eval.perCase,
        gate
      },
      null,
      2
    )}\n`
  )
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((err) => {
    process.stderr.write(`Error: ${err.message}\n`)
    process.exitCode = 1
  })
}
