import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import {
  hashManifestPayload,
  validateModelManifest
} from '../../../packages/bitcoin-agent/src/manifest.mjs'
import { PROTOCOL_VERSION } from '../../../packages/bitcoin-agent/src/protocol.mjs'

export const TRAINING_PROFILES = {
  '1.5b-low-ram': {
    adapterPath: 'adapters/qwen2.5-1.5b-bitcoin-lora',
    baseModel: 'Qwen/Qwen2.5-1.5B-Instruct',
    batchSize: 4,
    chatTemplate: 'chatml',
    contextLength: 4096,
    gradAccumulation: 4,
    iters: 1200,
    learningRate: 1e-4,
    loraAlpha: 32,
    loraLayers: 16,
    loraRank: 16,
    minRamGb: 1.5,
    modelId: 'satsigner-bitcoin-1.5b-v1',
    recommendedRamGb: 2.2,
    targetHardware: 'Mac Mini M2 (16 GB) / Budget-Mid Android (6–8 GB RAM)'
  },
  '3b-flagship': {
    adapterPath: 'adapters/qwen2.5-3b-bitcoin-lora',
    baseModel: 'Qwen/Qwen2.5-3B-Instruct',
    batchSize: 2,
    chatTemplate: 'chatml',
    contextLength: 4096,
    gradAccumulation: 8,
    iters: 1600,
    learningRate: 8e-5,
    loraAlpha: 32,
    loraLayers: 16,
    loraRank: 16,
    minRamGb: 2.6,
    modelId: 'satsigner-bitcoin-3b-v1',
    recommendedRamGb: 3.5,
    targetHardware: 'MacBook M1 Max (64 GB) / Flagship Android (8–12 GB RAM)'
  },
  '1.5b-v2-low-ram': {
    adapterPath: 'adapters/qwen2.5-1.5b-bitcoin-v2-lora',
    baseModel: 'Qwen/Qwen2.5-1.5B-Instruct',
    batchSize: 4,
    chatTemplate: 'chatml',
    contextLength: 4096,
    gradAccumulation: 4,
    iters: 1200,
    learningRate: 1e-4,
    loraAlpha: 32,
    loraLayers: 16,
    loraRank: 16,
    minRamGb: 1.5,
    modelId: 'satsigner-bitcoin-1.5b-v2',
    recommendedRamGb: 2.2,
    targetHardware: 'Mac Mini M2 (16 GB) / Budget-Mid Android (6–8 GB RAM)'
  }
}

export function getTrainingProfile(profileId) {
  const profile = TRAINING_PROFILES[profileId]
  if (!profile) {
    throw new Error(
      `Unknown training profile: ${String(profileId)}. Expected one of: ${Object.keys(TRAINING_PROFILES).join(', ')}`
    )
  }
  return profile
}

export function buildMlxSftCommand({
  adapterDir,
  dataDir,
  profileId = '1.5b-low-ram'
}) {
  const profile = getTrainingProfile(profileId)
  const resolvedAdapterDir = adapterDir || profile.adapterPath
  const args = [
    '-m',
    'mlx_lm.lora',
    '--model',
    profile.baseModel,
    '--train',
    '--data',
    dataDir,
    '--adapter-path',
    resolvedAdapterDir,
    '--batch-size',
    String(profile.batchSize),
    '--iters',
    String(profile.iters),
    '--learning-rate',
    String(profile.learningRate),
    '--num-layers',
    String(profile.loraLayers),
    '--max-seq-length',
    String(profile.contextLength),
    '--grad-checkpoint'
  ]
  return {
    args,
    command: 'python3',
    display: `python3 ${args.join(' ')}`,
    profile
  }
}

export function buildDpoConfig({
  adapterDir,
  beta = 0.1,
  dpoDataPath,
  outputDir,
  profileId = '1.5b-low-ram'
}) {
  const profile = getTrainingProfile(profileId)
  return {
    adapterDir: adapterDir || profile.adapterPath,
    baseModel: profile.baseModel,
    beta,
    dpoDataPath,
    epochs: 1,
    learningRate: 5e-6,
    maxLength: profile.contextLength,
    outputDir,
    profileId
  }
}

export function buildGgufExportPlan({
  adapterDir,
  fusedDir,
  ggufFp16Path,
  llamaCppDir,
  profileId = '1.5b-low-ram',
  quantizations = ['Q4_K_M', 'Q8_0'],
  quantizedDir
}) {
  const profile = getTrainingProfile(profileId)
  const fuseArgs = [
    '-m',
    'mlx_lm.fuse',
    '--model',
    profile.baseModel,
    '--adapter-path',
    adapterDir || profile.adapterPath,
    '--save-path',
    fusedDir,
    '--de-quantize'
  ]
  const convertScript = path.join(llamaCppDir, 'convert_hf_to_gguf.py')
  const convertArgs = [
    convertScript,
    fusedDir,
    '--outfile',
    ggufFp16Path,
    '--outtype',
    'f16'
  ]

  const quantSteps = quantizations.map((quant) => {
    const outPath = path.join(quantizedDir, `${profile.modelId}-${quant}.gguf`)
    return {
      args: [ggufFp16Path, outPath, quant],
      command: 'llama-quantize',
      display: `llama-quantize ${ggufFp16Path} ${outPath} ${quant}`,
      outputPath: outPath,
      quantization: quant
    }
  })

  return {
    convert: {
      args: convertArgs,
      command: 'python3',
      display: `python3 ${convertArgs.join(' ')}`
    },
    fuse: {
      args: fuseArgs,
      command: 'python3',
      display: `python3 ${fuseArgs.join(' ')}`
    },
    profile,
    quantize: quantSteps
  }
}

function sha256FileStream(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export async function buildSignedModelManifest({
  ggufPath,
  grammarPath,
  profileId = '1.5b-low-ram',
  quantization = 'Q4_K_M',
  releasedAt = new Date().toISOString(),
  signFn,
  signatureScheme = 'nostr-bip340',
  signer,
  urls
}) {
  const profile = getTrainingProfile(profileId)
  if (typeof signFn !== 'function') {
    throw new TypeError(
      'signFn(payloadHashHex) is required to sign the manifest'
    )
  }

  const [ggufStat, ggufSha256, grammarBytes] = await Promise.all([
    stat(ggufPath),
    sha256FileStream(ggufPath),
    readFile(grammarPath)
  ])
  const grammarSha256 = createHash('sha256').update(grammarBytes).digest('hex')

  const unsignedManifest = {
    base_model: profile.baseModel,
    chat_template: profile.chatTemplate,
    context_length: profile.contextLength,
    display_name: `Satsigner Bitcoin Copilot (${profileId}, ${quantization})`,
    format: 'gguf',
    gbnf_grammar: {
      sha256: grammarSha256,
      version: PROTOCOL_VERSION
    },
    min_ram_gb: profile.minRamGb,
    model_id: `${profile.modelId}-${quantization.toLowerCase().replaceAll('_', '-')}`,
    protocol_version: PROTOCOL_VERSION,
    quantization,
    recommended_ram_gb: profile.recommendedRamGb,
    released_at: releasedAt,
    schema_version: '1.0.0',
    sha256: ggufSha256,
    size_bytes: ggufStat.size,
    urls
  }

  const payloadHash = hashManifestPayload(unsignedManifest)
  const sig = await signFn(payloadHash, unsignedManifest)

  const manifest = {
    ...unsignedManifest,
    signature: {
      scheme: signatureScheme,
      sig,
      signer
    }
  }

  const validation = validateModelManifest(manifest)
  if (!validation.ok) {
    throw new Error(
      `Generated manifest invalid: ${validation.errors.join('; ')}`
    )
  }

  return { manifest, payloadHash }
}

export async function writeManifestFile(manifestPath, manifest) {
  await writeFile(
    manifestPath,
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  )
  return manifestPath
}
