import { useEffect, useState } from 'react'

const DEFAULT_TICK_MS = 30_000

type UseNowOptions = {
  /** While false the clock stops and keeps the last time it read. */
  enabled?: boolean
  intervalMs?: number
  /** The clock stops once it reaches this time. */
  until?: number
}

/** Tick `Date.now()` on an interval for relative countdowns. */
function useNow({
  enabled = true,
  intervalMs = DEFAULT_TICK_MS,
  until
}: UseNowOptions = {}): number {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) {
      return
    }
    const id = setInterval(() => {
      const tickMs = Date.now()
      setNowMs(tickMs)
      if (until !== undefined && tickMs >= until) {
        clearInterval(id)
      }
    }, intervalMs)
    return () => clearInterval(id)
  }, [enabled, intervalMs, until])

  return nowMs
}

export { useNow }
