import { SYNC_CANCELLED_ERROR } from '@/constants/sync'

/** For loops of requests: stops before the next one once a sync is cancelled. */
export function throwIfAborted(signal: AbortSignal | undefined) {
  if (signal?.aborted) {
    throw new Error(SYNC_CANCELLED_ERROR)
  }
}
