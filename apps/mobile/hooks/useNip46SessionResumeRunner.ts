import { useQuery } from '@tanstack/react-query'

import { NOSTR_NIP46_RECONNECT_MAX_MS } from '@/constants/nostr'
import { startNip46Session } from '@/hooks/useNip46SessionManager'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import { getNip46Runtime } from '@/services/nip46Sessions'
import { useNip46Store } from '@/store/nip46'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import type { Nip46Session, NostrIdentity } from '@/types/models/Nostr'
import { canNostrIdentitySignRemotely } from '@/utils/nip46'
import { isOpenBunkerOffer } from '@/utils/nip46Bunker'

const NIP46_SESSION_RESUME_QUERY_KEY = ['nip46', 'sessionResumeRunner']
const KEY_SEPARATOR = ','

function selectPairedSessionIds({ sessions }: { sessions: Nip46Session[] }) {
  return sessions
    .filter((session) => !isOpenBunkerOffer(session))
    .map((session) => session.id)
    .join(KEY_SEPARATOR)
}

function selectSignerNpubs({ identities }: { identities: NostrIdentity[] }) {
  return identities
    .filter(canNostrIdentitySignRemotely)
    .map((identity) => identity.npub)
    .join(KEY_SEPARATOR)
}

function isStopped(session: Nip46Session): boolean {
  return (
    !isOpenBunkerOffer(session) &&
    session.connectionStatus !== 'connecting' &&
    getNip46Runtime(session.id) === null
  )
}

/** Starts every stored session that has no bunker; resolves to how many did. */
async function resumeNip46Sessions(): Promise<number> {
  const nsecs = new Map(
    useNostrIdentityStore
      .getState()
      .identities.filter(canNostrIdentitySignRemotely)
      .map((identity) => [identity.npub, identity.nsec])
  )
  const starts = useNip46Store
    .getState()
    .sessions.filter(isStopped)
    .flatMap((session) => {
      const nsec = nsecs.get(session.signerNpub)
      return nsec ? [startNip46Session(session, nsec)] : []
    })
  const results = await Promise.allSettled(starts)
  return results.filter(({ status }) => status === 'fulfilled').length
}

/**
 * Locking stops every remote signing session and drops the keys. This brings
 * the paired apps back once the keys are loaded again, and keeps trying the
 * ones whose relays can't be reached.
 */
function useNip46SessionResumeRunner() {
  const isNostrAllowed = useServiceAccess('nostr')
  const sessionIds = useNip46Store(selectPairedSessionIds)
  const signerNpubs = useNostrIdentityStore(selectSignerNpubs)
  return useQuery({
    enabled: isNostrAllowed && sessionIds !== '' && signerNpubs !== '',
    queryFn: resumeNip46Sessions,
    queryKey: [...NIP46_SESSION_RESUME_QUERY_KEY, sessionIds, signerNpubs],
    refetchInterval: NOSTR_NIP46_RECONNECT_MAX_MS,
    retry: false,
    staleTime: 0
  })
}

export { resumeNip46Sessions, useNip46SessionResumeRunner }
