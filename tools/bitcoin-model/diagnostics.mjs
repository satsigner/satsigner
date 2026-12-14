import { execFile } from 'node:child_process'
import { statfs } from 'node:fs/promises'
import os from 'node:os'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const PROBE_TIMEOUT_MS = 3000
const GIB = 1024 ** 3

export const REQUIRED_TOOLS = [
  {
    args: ['--version'],
    bin: 'python3',
    hint: 'Python runtime for MLX / training / eval scripts',
    id: 'python3',
    required: true
  },
  {
    args: ['--version'],
    bin: 'uv',
    hint: 'Isolated Python env manager (brew install uv)',
    id: 'uv',
    required: true
  },
  {
    args: ['version'],
    bin: 'hf',
    fallbackBin: 'huggingface-cli',
    hint: 'Download base models & datasets (uv tool install huggingface_hub)',
    id: 'hf',
    required: true
  },
  {
    args: ['--version'],
    bin: 'llama-cli',
    hint: 'Local GGUF inference & smoke tests (brew install llama.cpp)',
    id: 'llama-cli',
    required: true
  },
  {
    args: ['--version'],
    bin: 'llama-quantize',
    hint: 'Quantize merged FP16 models to Q4_K_M / Q8_0 (brew install llama.cpp)',
    id: 'llama-quantize',
    required: true
  },
  {
    args: ['--version'],
    bin: 'llama-bench',
    hint: 'Measure prompt & generation tok/s (brew install llama.cpp)',
    id: 'llama-bench',
    required: false
  },
  {
    args: ['version'],
    bin: 'adb',
    hint: 'Push GGUF & benchmark on connected Android arm64-v8a device',
    id: 'adb',
    required: true
  }
]

export function classifyAppleSilicon({ chip, totalRamGb }) {
  const normalized = String(chip || '').toLowerCase()
  const isAppleSilicon = normalized.includes('apple m')
  if (!isAppleSilicon) {
    return {
      profile: 'non-apple-silicon',
      recommendation:
        'Non-Apple Silicon host. Use llama.cpp CPU/CUDA or run training on Mac Mini M2 / MacBook M1 Max.',
      suitableFor: ['evals', 'gguf-quantize']
    }
  }
  if (totalRamGb >= 48) {
    return {
      profile: 'm-max-studio',
      recommendation:
        'High-memory Apple Silicon (≥48 GB unified). Ideal for MLX LoRA/QLoRA SFT + DPO on 1.5B, 3B, and 7B models, plus local 7B–32B distillation.',
      suitableFor: [
        'mlx-lora-1.5b',
        'mlx-lora-3b',
        'mlx-lora-7b',
        'distillation',
        'gguf-quantize',
        'evals'
      ]
    }
  }
  if (totalRamGb >= 24) {
    return {
      profile: 'm-pro-24g',
      recommendation:
        '24–32 GB Apple Silicon. Comfortable for MLX QLoRA SFT + DPO on 1.5B and 3B models, GGUF export, and evals.',
      suitableFor: ['mlx-lora-1.5b', 'mlx-lora-3b', 'gguf-quantize', 'evals']
    }
  }
  if (totalRamGb >= 16) {
    return {
      profile: 'm-base-16g',
      recommendation:
        '16 GB Apple Silicon (e.g. Mac Mini M2 16 GB). Good for MLX 4-bit QLoRA on 1.5B–3B with small batch size & grad checkpointing, GGUF conversion, and evals.',
      suitableFor: [
        'mlx-qlora-1.5b',
        'mlx-qlora-3b-small-batch',
        'gguf-quantize',
        'evals'
      ]
    }
  }
  return {
    profile: 'm-base-8g',
    recommendation:
      '8 GB Apple Silicon (e.g. Mac Mini M2 8 GB). Best for 0.5B–1.5B 4-bit QLoRA, GGUF Q4_K_M inference, and Android adb benchmarking; use the M1 Max for 3B+ training.',
    suitableFor: ['mlx-qlora-1b', 'gguf-quantize', 'evals']
  }
}

export function parseAdbDevices(stdout) {
  const devices = []
  for (const raw of String(stdout || '').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('List of devices')) {
      continue
    }
    const parts = line.split(/\s+/)
    const [serial, state] = parts
    if (!serial || !state) {
      continue
    }
    const props = {}
    for (const token of parts.slice(2)) {
      const idx = token.indexOf(':')
      if (idx > 0) {
        props[token.slice(0, idx)] = token.slice(idx + 1)
      }
    }
    devices.push({
      model: props.model || props.device || '',
      serial,
      state
    })
  }
  return devices
}

export function parseMemTotalGb(meminfoText) {
  const match = /MemTotal:\s+(\d+)\s+kB/i.exec(String(meminfoText || ''))
  if (!match) {
    return null
  }
  const kb = Number.parseInt(match[1], 10)
  return Math.round((kb / (1024 * 1024)) * 10) / 10
}

async function execQuiet(bin, args, timeout = PROBE_TIMEOUT_MS) {
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, { timeout })
    const line =
      `${stdout || ''}\n${stderr || ''}`
        .split('\n')
        .map((entry) => entry.trim())
        .find(Boolean) || ''
    return { ok: true, output: line }
  } catch (error) {
    return {
      code: error?.code || 'ERR',
      ok: false,
      output: ''
    }
  }
}

async function probeTool(spec) {
  const primary = await execQuiet(spec.bin, spec.args)
  if (primary.ok) {
    return {
      ...spec,
      available: true,
      resolvedBin: spec.bin,
      version: primary.output.slice(0, 120)
    }
  }
  if (spec.fallbackBin) {
    const fallback = await execQuiet(spec.fallbackBin, spec.args)
    if (fallback.ok) {
      return {
        ...spec,
        available: true,
        resolvedBin: spec.fallbackBin,
        version: fallback.output.slice(0, 120)
      }
    }
  }
  return {
    ...spec,
    available: false,
    resolvedBin: null,
    version: ''
  }
}

async function probePythonPackage(moduleName) {
  const res = await execQuiet('python3', [
    '-c',
    `import ${moduleName}; print(getattr(${moduleName}, '__version__', 'installed'))`
  ])
  return {
    available: res.ok,
    name: moduleName,
    version: res.ok ? res.output.slice(0, 60) : ''
  }
}

async function probeDisk(targetPath) {
  try {
    const info = await statfs(targetPath)
    const totalGb = Math.round(((info.blocks * info.bsize) / GIB) * 10) / 10
    const freeGb = Math.round(((info.bavail * info.bsize) / GIB) * 10) / 10
    return { freeGb, path: targetPath, totalGb }
  } catch {
    return { freeGb: null, path: targetPath, totalGb: null }
  }
}

async function probeAndroidDevices() {
  const list = await execQuiet('adb', ['devices', '-l'])
  if (!list.ok) {
    return { adbAvailable: false, devices: [] }
  }
  let rawStdout = ''
  try {
    const res = await execFileAsync('adb', ['devices', '-l'], {
      timeout: PROBE_TIMEOUT_MS
    })
    rawStdout = res.stdout
  } catch {
    return { adbAvailable: false, devices: [] }
  }
  const devices = parseAdbDevices(rawStdout)
  const enriched = await Promise.all(
    devices.map(async (device) => {
      if (device.state !== 'device') {
        return { ...device, abi: '', androidVersion: '', ramGb: null }
      }
      const [abiRes, verRes, memRes] = await Promise.all([
        execQuiet('adb', [
          '-s',
          device.serial,
          'shell',
          'getprop',
          'ro.product.cpu.abi'
        ]),
        execQuiet('adb', [
          '-s',
          device.serial,
          'shell',
          'getprop',
          'ro.build.version.release'
        ]),
        execQuiet('adb', [
          '-s',
          device.serial,
          'shell',
          'head',
          '-n',
          '1',
          '/proc/meminfo'
        ])
      ])
      return {
        ...device,
        abi: abiRes.ok ? abiRes.output : '',
        androidVersion: verRes.ok ? verRes.output : '',
        ramGb: memRes.ok ? parseMemTotalGb(memRes.output) : null
      }
    })
  )
  return { adbAvailable: true, devices: enriched }
}

export async function collectDiagnostics(workspacePath) {
  const cpus = os.cpus()
  const totalRamGb = Math.round((os.totalmem() / GIB) * 10) / 10
  const freeRamGb = Math.round((os.freemem() / GIB) * 10) / 10
  const chip = cpus[0]?.model || os.arch()

  const [tools, mlx, mlxLm, torch, transformers, disk, android] =
    await Promise.all([
      Promise.all(REQUIRED_TOOLS.map(probeTool)),
      probePythonPackage('mlx'),
      probePythonPackage('mlx_lm'),
      probePythonPackage('torch'),
      probePythonPackage('transformers'),
      probeDisk(workspacePath),
      probeAndroidDevices()
    ])

  const hostProfile = classifyAppleSilicon({ chip, totalRamGb })

  return {
    android,
    disk,
    host: {
      arch: os.arch(),
      chip,
      cores: cpus.length,
      freeRamGb,
      hostname: os.hostname(),
      platform: os.platform(),
      profile: hostProfile.profile,
      recommendation: hostProfile.recommendation,
      suitableFor: hostProfile.suitableFor,
      totalRamGb
    },
    pythonPackages: [mlx, mlxLm, torch, transformers],
    tools
  }
}
