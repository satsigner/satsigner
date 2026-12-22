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
import {
  isPayjoinFallback,
  isPayjoinSuccess
} from '@/utils/payjoinSessionStatus'

const PENDING_STATUS_LABEL_KEYS = new Set([
  'receive.payjoin.status.contributing',
  'receive.payjoin.status.initializing',
  'receive.payjoin.status.negotiating',
  'receive.payjoin.status.polling',
  'receive.payjoin.status.receivedOriginal',
  'receive.payjoin.status.waiting'
])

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
  const error =
    addressQuery.error?.message ??
    (session?.status === 'error' ? session.error : undefined) ??
    receiver.startError
  const statusLabelKey =
    receiver.statusLabelKey ??
    (addressQuery.isLoading ? 'receive.payjoin.status.initializing' : null)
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

  function restart() {
    if (addressQuery.error) {
      void addressQuery.refetch()
      return
    }
    void receiver.restartSession()
  }

  return {
    available: payjoinArmed && isNativeAvailable(),
    busy,
    completed,
    error,
    fellBack,
    payjoinUri: receiver.payjoinUri,
    restart,
    statusLabelKey,
    txid: session?.txid
  }
}
