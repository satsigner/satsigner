import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { toast } from 'sonner-native'

import { isNativeAvailable } from '@/api/payjoinNative'
import {
  ARK_BOARD_COSIGN_SESSION_EXPIRED,
  ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
  ARK_BOARD_PAYJOIN_NATIVE_MISSING,
  ARK_LEGACY_BOARD_FUNDING_MISMATCH
} from '@/constants/ark'
import { PAYJOIN_BOARD_COSIGN_FAILED_ERROR } from '@/constants/payjoin'
import {
  invalidateArkBoardQueries,
  useArkBoardFundingInfo
} from '@/hooks/useArkBoard'
import { usePayjoinReceiver } from '@/hooks/usePayjoinReceiver'
import { t } from '@/locales'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import { useSettingsStore } from '@/store/settings'
import type { ArkAccount } from '@/types/models/Ark'
import type { PayjoinSession } from '@/types/payjoin'
import { isPayjoinSuccess } from '@/utils/payjoinSessionStatus'

const PENDING_STATUS_LABEL_KEYS = new Set([
  'receive.payjoin.status.contributing',
  'receive.payjoin.status.initializing',
  'receive.payjoin.status.negotiating',
  'receive.payjoin.status.polling',
  'receive.payjoin.status.receivedOriginal',
  'receive.payjoin.status.waiting'
])

export function displayBoardPayjoinError(error: string | undefined) {
  if (!error) {
    return undefined
  }
  const cosignPrefix = `${PAYJOIN_BOARD_COSIGN_FAILED_ERROR}: `
  const reason = error.startsWith(cosignPrefix)
    ? error.slice(cosignPrefix.length)
    : error
  if (reason === ARK_BOARD_PAYJOIN_NATIVE_MISSING) {
    return t('ark.board.error.payjoinNative')
  }
  if (reason === ARK_LEGACY_BOARD_FUNDING_MISMATCH) {
    return t('ark.board.cosign.error.legacyFundingMismatch')
  }
  return error
}

type BoardPayjoinFailureInput = {
  fundingError: string | undefined
  session: Pick<PayjoinSession, 'error' | 'status'> | null
  startError: string | undefined
}

/**
 * A QR that started too late for its funding address's cosign session counts
 * as expired. Both offer New QR, unless asking for a new address failed: that
 * error shows instead.
 */
export function resolveBoardPayjoinFailure({
  fundingError,
  session,
  startError
}: BoardPayjoinFailureInput) {
  const sessionError = session?.status === 'error' ? session.error : undefined
  const cosignSessionClosed = startError === ARK_BOARD_COSIGN_SESSION_EXPIRED
  const startFailure = cosignSessionClosed ? undefined : startError
  const error = displayBoardPayjoinError(
    fundingError ?? sessionError ?? startFailure
  )
  const expired =
    !error && (session?.status === 'expired' || cosignSessionClosed)
  return { error, expired }
}

/**
 * The receiver arms once the Payjoin tab has asked for a funding address. A
 * board QR left live by an earlier visit may be mid-payment, so the screen
 * opens on that tab to keep reading the sender's proposal.
 */
export function hasLiveBoardPayjoin(accountId: string | undefined): boolean {
  if (!accountId) {
    return false
  }
  const session = usePayjoinSessionsStore
    .getState()
    .getActiveReceiverSession(accountId)
  return !!session?.board
}

/**
 * Payjoin boarding: a BIP77 receiver session whose destination is the ark
 * board funding address. The sender's payjoin transaction funds the board
 * directly — no separate deposit + board step.
 *
 * The funding address is only spendable through the boardPsbt cosign path, so
 * this hook only ever exposes the live payjoin URI, never the bare address:
 * paying it with a plain (non-payjoin) send would strand the funds.
 */
export function useArkBoardPayjoin(
  account: ArkAccount | undefined,
  selected: boolean
) {
  const queryClient = useQueryClient()
  const payjoinEnabled = useSettingsStore((s) => s.payjoinEnabled)
  const payjoinCoordinationMode = useSettingsStore(
    (s) => s.payjoinCoordinationMode
  )
  const payjoinArmed =
    payjoinEnabled && payjoinCoordinationMode === 'directory' && !!account

  // A funding address starts its cosign session clock, so the screen asks for
  // one only once the user opens the Payjoin tab.
  const fundingInfoQuery = useArkBoardFundingInfo(
    account?.id,
    payjoinArmed && selected
  )
  const fundingInfo = fundingInfoQuery.data

  const receiver = usePayjoinReceiver({
    accountId: account?.id ?? '',
    address: fundingInfo?.address,
    board:
      account && fundingInfo
        ? {
            expiryHeight: fundingInfo.expiryHeight,
            serverId: account.serverId,
            session: fundingInfo.session,
            userPubkey: fundingInfo.userPubkey
          }
        : undefined,
    // A board QR is paid from another wallet — scan, build, review, sign — so
    // it gets the longest mailbox the Ark server's cosign session allows.
    ttlMs: ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
    utxos: []
  })

  const { session } = receiver
  const accountId = account?.id
  const completed = !!session && isPayjoinSuccess(session.status)
  const { error, expired } = resolveBoardPayjoinFailure({
    fundingError: fundingInfoQuery.error?.message,
    session,
    startError: receiver.startError
  })
  const statusLabelKey = completed
    ? 'ark.board.payjoinWaitingBroadcast'
    : expired
      ? 'ark.board.payjoinExpired'
      : (receiver.statusLabelKey ??
        (fundingInfoQuery.isLoading
          ? 'receive.payjoin.status.initializing'
          : null))
  const busy =
    receiver.negotiating ||
    (!!statusLabelKey && PENDING_STATUS_LABEL_KEYS.has(statusLabelKey))

  // Handshake complete is not a broadcast. Tell the sender to finish sending.
  const notifiedSessionIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (!completed || !session?.id || !accountId) {
      return
    }
    if (notifiedSessionIdRef.current === session.id) {
      return
    }
    notifiedSessionIdRef.current = session.id
    toast.info(t('ark.board.payjoinWaitingBroadcast'))
    void invalidateArkBoardQueries(queryClient, accountId)
  }, [accountId, completed, queryClient, session?.id])

  // The server cosigns one board per funding address, within minutes of
  // making it. A new QR needs a new address; its arrival starts the session.
  function restart() {
    void fundingInfoQuery.refetch()
  }

  return {
    available: payjoinArmed && isNativeAvailable(),
    busy,
    completed,
    error,
    expired,
    payjoinUri: receiver.payjoinUri,
    restart,
    statusLabelKey,
    txid: session?.txid
  }
}
