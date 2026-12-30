import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner-native'

import { isNativeAvailable } from '@/api/payjoinNative'
import {
  invalidateArkBoardQueries,
  useArkOnchainAddress
} from '@/hooks/useArkBoard'
import { usePayjoinReceiver } from '@/hooks/usePayjoinReceiver'
import { t } from '@/locales'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import { useSettingsStore } from '@/store/settings'
import type { ArkAccount } from '@/types/models/Ark'
import type { PayjoinSession } from '@/types/payjoin'
import { isLegacyPayjoinBoard } from '@/utils/payjoinBoard'
import {
  isPayjoinFallback,
  isPayjoinSuccess
} from '@/utils/payjoinSessionStatus'

const PREPARING_LABEL_KEY = 'ark.board.payjoinPreparing'
const WAITING_LABEL_KEY = 'ark.board.payjoinWaitingPayment'

// A board receiver adds no coin, so it words these steps its own way. Its QR
// shows the address of the session, so another current address changes nothing.
const BOARD_STATUS_LABEL_KEYS = new Map([
  ['receive.payjoin.status.contributing', PREPARING_LABEL_KEY],
  ['receive.payjoin.status.otherAddress', WAITING_LABEL_KEY],
  ['receive.payjoin.status.polling', WAITING_LABEL_KEY],
  ['receive.payjoin.status.ready', WAITING_LABEL_KEY],
  ['receive.payjoin.status.receivedOriginal', PREPARING_LABEL_KEY],
  ['receive.payjoin.status.waiting', WAITING_LABEL_KEY]
])

// Where the coins of a payment that skips the board end up.
const BOARDING_WALLET_GUIDANCE_KEYS = {
  description: 'ark.board.payjoinDescription',
  fallback: 'ark.board.payjoinFallbackHint',
  undelivered: 'ark.board.payjoinUndeliveredHint'
}
const BOARD_ADDRESS_GUIDANCE_KEYS = {
  description: 'ark.board.payjoinLegacyDescription',
  fallback: 'ark.board.payjoinLegacyFallbackHint',
  undelivered: 'ark.board.payjoinLegacyUndeliveredHint'
}

// A registered board keeps nativeState while retrying a failed directory post.
function isBoardRetryingPost(session: PayjoinSession): boolean {
  return session.status === 'error' && !!session.txid && !!session.nativeState
}

// A board has a txid once registered and drops nativeState once retries stop.
function isBoardUndelivered(session: PayjoinSession): boolean {
  return session.status === 'error' && !!session.txid && !session.nativeState
}

function resolveOutcomeLabelKey(
  session: PayjoinSession | null
): string | undefined {
  if (!session) {
    return undefined
  }
  if (isPayjoinSuccess(session.status)) {
    return 'ark.board.payjoinWaitingBroadcast'
  }
  if (isBoardUndelivered(session)) {
    return 'ark.board.payjoinUndelivered'
  }
  return isPayjoinFallback(session.status)
    ? 'ark.board.payjoinFallback'
    : undefined
}

/**
 * A board QR left live by an earlier visit may be mid-payment, so the screen
 * opens on the Payjoin tab to keep reading the sender's proposal.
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
 * Payjoin boarding: a BIP77 receiver session on the account's boarding wallet
 * address. A sender that payjoins has its payment moved to a board, so it needs
 * no separate deposit + board step. Any other payment to the QR, or a payjoin
 * that cannot board, lands in the boarding wallet and is boarded from there.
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

  // The mailbox is made when the user first opens the Payjoin tab, then stays
  // armed on the other tabs: its QR may already be on its way to a sender.
  const [opened, setOpened] = useState(selected)
  if (selected && !opened) {
    setOpened(true)
  }

  const addressQuery = useArkOnchainAddress(account?.id)
  const receiver = usePayjoinReceiver({
    accountId: account?.id ?? '',
    address: payjoinArmed && opened ? addressQuery.data : undefined,
    board: account ? { serverId: account.serverId } : undefined,
    network: account?.network,
    utxos: []
  })

  const { session } = receiver
  const accountId = account?.id
  const completed = !!session && isPayjoinSuccess(session.status)
  const fellBack = !!session && isPayjoinFallback(session.status)
  const retryingPost = !!session && isBoardRetryingPost(session)
  const undelivered = !!session && isBoardUndelivered(session)
  const paysBoardAddress = isLegacyPayjoinBoard(session?.board)
  const error =
    addressQuery.error?.message ??
    (session?.status === 'error' && !undelivered && !retryingPost
      ? session.error
      : undefined) ??
    receiver.startError
  const receiverStatusLabelKey =
    receiver.statusLabelKey ??
    (addressQuery.isLoading ? 'receive.payjoin.status.initializing' : null)
  const statusLabelKey = retryingPost
    ? PREPARING_LABEL_KEY
    : receiverStatusLabelKey
      ? (BOARD_STATUS_LABEL_KEYS.get(receiverStatusLabelKey) ??
        receiverStatusLabelKey)
      : null
  // A sender already answered this QR, so nobody else should scan it.
  const payjoinUri =
    statusLabelKey === PREPARING_LABEL_KEY ? undefined : receiver.payjoinUri

  // The user may be on another tab when the payjoin ends.
  const outcomeLabelKey = resolveOutcomeLabelKey(session)
  const notifiedSessionIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (!outcomeLabelKey || !session?.id || !accountId) {
      return
    }
    if (notifiedSessionIdRef.current === session.id) {
      return
    }
    notifiedSessionIdRef.current = session.id
    toast.info(t(outcomeLabelKey))
    void invalidateArkBoardQueries(queryClient, accountId)
  }, [accountId, outcomeLabelKey, queryClient, session?.id])

  // Each QR asked for gets its own address, whose arrival starts the session.
  function restart() {
    void addressQuery.refetch()
  }

  return {
    available: payjoinArmed && isNativeAvailable(),
    completed,
    error,
    expiresAt: session?.expiresAt,
    fellBack,
    guidanceKeys: paysBoardAddress
      ? BOARD_ADDRESS_GUIDANCE_KEYS
      : BOARDING_WALLET_GUIDANCE_KEYS,
    payjoinUri,
    paysBoardAddress,
    restart,
    starting: receiver.starting || addressQuery.isFetching,
    statusLabelKey,
    txid: session?.txid,
    undelivered
  }
}
