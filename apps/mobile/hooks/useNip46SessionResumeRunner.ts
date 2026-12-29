import { useQuery } from '@tanstack/react-query'

import { NOSTR_NIP46_RECONNECT_MAX_MS } from '@/constants/nostr'
import { startNip46Session } from '@/hooks/useNip46SessionManager'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import { getNip46Runtime } from '@/services/nip46Sessions'
import { useNip46Store } from '@/store/nip46'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import type { Nip46Session, NostrIdentity } from '@/types/models/Nostr'
import { canNostrIdentitySignRemotely } from '@/utils/nip46'

const NIP46_SESSION_RESUME_QUERY_KEY = ['nip46', 'sessionResumeRunner']
const KEY_SEPARATOR = ','

// A pairing that never finished, or that was stored before `pairedAt` existed,
// only comes back when the user pairs the app again.
function isPaired(session: Nip46Session): boolean {
  return session.pairedAt !== undefined
}

// "Disconnect all" turns the relays of every identity off, and that has to
// hold for its remote signing too.
function canResumeSigning(identity: NostrIdentity): boolean {
  return (
    identity.relayConnected === true && canNostrIdentitySignRemotely(identity)
  )
}

function selectPairedSessionIds({ sessions }: { sessions: Nip46Session[] }) {
  return sessions
    .filter(isPaired)
    .map((session) => session.id)
    .join(KEY_SEPARATOR)
}

function selectSignerNpubs({ identities }: { identities: NostrIdentity[] }) {
  return identities
    .filter(canResumeSigning)
    .map((identity) => identity.npub)
    .join(KEY_SEPARATOR)
}

function isStopped(session: Nip46Session): boolean {
  return (
    isPaired(session) &&
    session.connectionStatus !== 'connecting' &&
    getNip46Runtime(session.id) === null
  )
}

/** Starts every paired session that has no bunker; resolves to how many did. */
async function resumeNip46Sessions(): Promise<number> {
  const nsecs = new Map(
    useNostrIdentityStore
      .getState()
      .identities.filter(canResumeSigning)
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
