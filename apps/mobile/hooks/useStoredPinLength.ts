import { useQuery } from '@tanstack/react-query'

import { PIN_SIZE } from '@/config/auth'
import { getStoredPinLength } from '@/utils/pin'
import { applyPendingPinKdfCommit } from '@/utils/pinKdf'

// A PIN change cut short keeps its new length in the commit journal; the
// pad must use it, or the new PIN could not be typed.
async function fetchStoredPinLength() {
  await applyPendingPinKdfCommit().catch(() => undefined)
  return (await getStoredPinLength()) ?? PIN_SIZE
}

const STORED_PIN_LENGTH_QUERY_KEY = ['stored-pin-length'] as const

/** Undefined until the stored PIN length has loaded. */
function useStoredPinLength() {
  const { data } = useQuery({
    // The length changes with the PIN, so a cached value can be stale.
    gcTime: 0,
    queryFn: fetchStoredPinLength,
    queryKey: STORED_PIN_LENGTH_QUERY_KEY,
    refetchOnMount: 'always',
    staleTime: 0
  })
  return data
}

export { STORED_PIN_LENGTH_QUERY_KEY, useStoredPinLength }
