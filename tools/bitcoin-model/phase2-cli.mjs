import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DEFAULT_TOTAL_EXAMPLES,
  writeCorpusToDir
} from './training/corpus-generator.mjs'
import {
  buildDpoConfig,
  buildGgufExportPlan,
  buildMlxSftCommand
} from './training/pipeline.mjs'
import { verifyJsonlFile } from './training/verifier.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WORKSPACE_ROOT =
  process.env.SATSIGNER_MODEL_DIR ||
  path.join(os.homedir(), '.cache', 'satsigner-models')

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag)
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1]
  }
  return fallback
}

async function main() {
  const mode = process.argv[2] || 'plan'
  const profileId = parseArg('--profile', '1.5b-low-ram')
  const totalExamples = Number(
    parseArg('--examples', String(DEFAULT_TOTAL_EXAMPLES))
  )
  const outDir = parseArg(
    '--out',
    path.join(WORKSPACE_ROOT, 'datasets', 'training')
  )
  const splitDir = parseArg(
    '--splits',
    path.join(WORKSPACE_ROOT, 'datasets', 'mlx-splits', profileId)
  )
  const llamaCppDir = parseArg(
    '--llama-cpp',
    path.join(os.homedir(), 'llama.cpp')
  )

  if (mode === 'generate') {
    const generated = await writeCorpusToDir(outDir, { totalExamples })
    const combinedLines = []
    for (const file of generated.files) {
      const content = await readFile(file.filePath, 'utf8')
      combinedLines.push(content.trimEnd())
    }
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'satsigner-corpus-'))
    try {
      const combinedPath = path.join(tmpDir, 'combined.jsonl')
      await writeFile(combinedPath, `${combinedLines.join('\n')}\n`, 'utf8')
      const verified = await verifyJsonlFile(combinedPath, { splitDir })
      process.stdout.write(
        `${JSON.stringify(
          {
            counts: generated.counts,
            dpoCount: generated.dpoCount,
            dpoPath: generated.dpoPath,
            outDir,
            verified: {
              acceptedCount: verified.acceptedCount,
              rejectedCount: verified.rejectedCount,
              splits: verified.splits
            }
          },
          null,
          2
        )}\n`
      )
    } finally {
      await rm(tmpDir, { force: true, recursive: true })
    }
    return
  }

  if (mode === 'verify') {
    const inputPath = parseArg('--input', '')
    if (!inputPath) {
      throw new Error('Pass --input <file.jsonl> for verify mode')
    }
    const outputPath = parseArg('--verified-out', '') || null
    const result = await verifyJsonlFile(inputPath, { outputPath, splitDir })
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    return
  }

  if (mode === 'plan') {
    const adapterDir = path.join(WORKSPACE_ROOT, 'models', 'trained', profileId)
    const fusedDir = path.join(
      WORKSPACE_ROOT,
      'models',
      'trained',
      `${profileId}-fused`
    )
    const ggufFp16Path = path.join(
      WORKSPACE_ROOT,
      'models',
      'quantized',
      `${profileId}-f16.gguf`
    )
    const quantizedDir = path.join(WORKSPACE_ROOT, 'models', 'quantized')
    await mkdir(quantizedDir, { recursive: true })

    const sft = buildMlxSftCommand({ adapterDir, dataDir: splitDir, profileId })
    const dpo = buildDpoConfig({
      adapterDir,
      dpoDataPath: path.join(outDir, 'dpo-safety-preferences.jsonl'),
      outputDir: `${adapterDir}-dpo`,
      profileId
    })
    const gguf = buildGgufExportPlan({
      adapterDir: dpo.outputDir,
      fusedDir,
      ggufFp16Path,
      llamaCppDir,
      profileId,
      quantizedDir
    })

    process.stdout.write(
      `${JSON.stringify(
        {
          dpo,
          gguf,
          grammarPath: path.resolve(
            HERE,
            '../../packages/bitcoin-agent/spec/tool-call.gbnf'
          ),
          sft
        },
        null,
        2
      )}\n`
    )
    return
  }

  throw new Error(
    `Unknown mode "${mode}". Supported modes: generate | verify | plan`
  )
}

main().catch((err) => {
  process.stderr.write(`Error: ${err.message}\n`)
  process.exitCode = 1
})
