import {
  MS_PER_SECOND,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE
} from '@/constants/time'

type ScanSample = {
  at: number
  height: number
}

type ScanThroughput = {
  blocksPerSec: number | null
  etaSeconds: number | null
  pct: number
}

const SAMPLE_WINDOW_MS = 20_000
const MIN_SAMPLE_SPAN_MS = 1000

/**
 * Derive scan throughput from successive block-height progress samples.
 * Call whenever a new height is observed while a scan is active; pass
 * `active: false` to clear accumulated samples.
 */
function createScanThroughputTracker() {
  let samples: ScanSample[] = []

  function reset() {
    samples = []
  }

  function update(
    currentHeight: number | undefined,
    tipHeight: number | undefined,
    active: boolean
  ): ScanThroughput {
    if (
      !active ||
      currentHeight === undefined ||
      tipHeight === undefined ||
      tipHeight <= 0
    ) {
      reset()
      return { blocksPerSec: null, etaSeconds: null, pct: 0 }
    }

    const pct = Math.min(100, Math.round((currentHeight / tipHeight) * 100))
    const now = Date.now()
    const last = samples.at(-1)
    if (!last || last.height !== currentHeight) {
      samples.push({ at: now, height: currentHeight })
    }

    samples = samples.filter((sample) => now - sample.at <= SAMPLE_WINDOW_MS)

    let blocksPerSec: number | null = null
    const [first] = samples
    const latest = samples.at(-1)
    if (samples.length >= 2 && latest) {
      const elapsedMs = latest.at - first.at
      const deltaBlocks = latest.height - first.height
      if (elapsedMs >= MIN_SAMPLE_SPAN_MS && deltaBlocks >= 0) {
        blocksPerSec = deltaBlocks / (elapsedMs / MS_PER_SECOND)
      }
    }

    const remaining = Math.max(0, tipHeight - currentHeight)
    const etaSeconds =
      blocksPerSec !== null && blocksPerSec > 0
        ? remaining / blocksPerSec
        : null

    return { blocksPerSec, etaSeconds, pct }
  }

  return { reset, update }
}

function formatScanDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  if (total < SECONDS_PER_MINUTE) {
    return `${total}s`
  }
  const hours = Math.floor(total / SECONDS_PER_HOUR)
  const minutes = Math.floor((total % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE)
  const secs = total % SECONDS_PER_MINUTE
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
  }
  return secs > 0 ? `${minutes}m ${secs}s` : `${minutes}m`
}

function formatBlocksPerSec(rate: number): string {
  if (rate >= 100) {
    return rate.toFixed(0)
  }
  if (rate >= 10) {
    return rate.toFixed(1)
  }
  return rate.toFixed(2)
}

export {
  createScanThroughputTracker,
  formatBlocksPerSec,
  formatScanDuration,
  type ScanThroughput
}
