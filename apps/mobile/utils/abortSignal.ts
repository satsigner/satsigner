import { SYNC_CANCELLED_ERROR } from '@/constants/sync'

export function throwIfAborted(signal: AbortSignal | undefined) {
  if (signal?.aborted) {
    throw new Error(SYNC_CANCELLED_ERROR)
  }
}
