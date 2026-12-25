import {
  approveNip46Request,
  rejectNip46Request
} from '@/hooks/useNip46SessionManager'
import { t } from '@/locales'
import { useNip46Store } from '@/store/nip46'
import { announceNip46Answer } from '@/utils/nip46AnswerToast'
import { isLentInChatSession } from '@/utils/nip46Bunker'

/**
 * Live NIP-46 requests from a signer lent in this chat session, so they can
 * be approved without leaving the thread.
 */
export function useNostrChatLiveSigner(
  identityNpub: string,
  peerPubkey: string,
  sessionId: string
) {
  const sessions = useNip46Store((state) => state.sessions)
  const pendingRequests = useNip46Store((state) => state.pendingRequests)
  const lentSessions = new Map(
    sessions
      .filter((session) =>
        isLentInChatSession(session, { identityNpub, peerPubkey, sessionId })
      )
      .map((session) => [session.id, session])
  )
  const currentRequest =
    pendingRequests.find((request) => lentSessions.has(request.sessionId)) ??
    null

  async function approve(requestId: string, alwaysAllow: boolean) {
    announceNip46Answer(
      await approveNip46Request(requestId, alwaysAllow),
      t('nip46.requestApproved')
    )
  }

  async function reject(requestId: string, alwaysReject: boolean) {
    announceNip46Answer(
      await rejectNip46Request(requestId, alwaysReject),
      t('nip46.requestRejected')
    )
  }

  function handleApprove(requestId: string, alwaysAllow: boolean) {
    void approve(requestId, alwaysAllow)
  }

  function handleReject(requestId: string, alwaysReject: boolean) {
    void reject(requestId, alwaysReject)
  }

  return {
    currentRequest,
    handleApprove,
    handleReject,
    requestSession: currentRequest
      ? lentSessions.get(currentRequest.sessionId)
      : undefined
  }
}
