import { useQuery } from '@tanstack/react-query'

import { useAuthStore } from '@/store/auth'
import { getStoredAuthMode } from '@/utils/pin'
import type { AuthMode } from '@/utils/pin'
import { applyPendingPinKdfCommit } from '@/utils/pinKdf'

// A mode change cut short keeps its new mode in the commit journal; the
// unlock screen must use it so the user can enter the new credential.
async function fetchStoredAuthMode(): Promise<AuthMode> {
  await applyPendingPinKdfCommit().catch(() => undefined)
  return (await getStoredAuthMode()) ?? useAuthStore.getState().authMode
}

const STORED_AUTH_MODE_QUERY_KEY = ['stored-auth-mode'] as const

/** Undefined until the stored auth mode has loaded. */
function useStoredAuthMode() {
  const { data } = useQuery({
    gcTime: 0,
    queryFn: fetchStoredAuthMode,
    queryKey: STORED_AUTH_MODE_QUERY_KEY
  })
  return data
}

export { STORED_AUTH_MODE_QUERY_KEY, useStoredAuthMode }
