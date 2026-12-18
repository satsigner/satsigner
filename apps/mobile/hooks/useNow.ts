import { useEffect, useState } from 'react'

/**
 * Tick `Date.now()` on an interval for relative countdowns. While disabled it
 * stops ticking and keeps the last time it read.
 */
function useNow(intervalMs = 30_000, enabled = true): number {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) {
      return
    }
    const id = setInterval(() => {
      setNowMs(Date.now())
    }, intervalMs)
    return () => clearInterval(id)
  }, [intervalMs, enabled])

  return nowMs
}

export { useNow }
