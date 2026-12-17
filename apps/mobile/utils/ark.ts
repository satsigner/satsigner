import { ARK_SERVERS, ARK_SUPPORTED_NETWORKS } from '@/constants/ark'
import { t } from '@/locales'
import type {
  ArkBalance,
  ArkDestinationDraft,
  ArkFeeRequest,
  ArkOnchainBalance,
  ArkServer
} from '@/types/models/Ark'
import type { Network } from '@/types/settings/blockchain'

export function arkNetworkLabel(network: Network): string {
  if (network === 'bitcoin') {
    return t('ark.network.bitcoin')
  }
  return t('ark.network.signet')
}

/**
 * The Ark network tab to open on: the app's selected network when Ark runs on
 * it, otherwise the first supported one.
 */
export function getArkNetworkTabIndex(selectedNetwork: Network): number {
  return Math.max(ARK_SUPPORTED_NETWORKS.indexOf(selectedNetwork), 0)
}

export function getArkServer(
  network: Network,
  id: ArkServer['id']
): ArkServer | undefined {
  return ARK_SERVERS[network].find((server) => server.id === id)
}

export type ArkBalanceRowKey =
  | 'offchain'
  | 'needsRefresh'
  | 'onchain'
  | 'onchainPending'
  | 'pendingBoard'
  | 'pendingInRound'
  | 'pendingArkoorSend'
  | 'pendingLightningSend'
  | 'claimableLightningReceive'
  | 'pendingOffboard'
  | 'pendingExit'

export type ArkBalanceRow = {
  key: ArkBalanceRowKey
  amountSats: number
}

export type ArkBalanceBreakdown = {
  totalSats: number
  boardingSats: number
  rows: ArkBalanceRow[]
  showBreakdown: boolean
}

/**
 * Every bucket bark reports is disjoint. `pendingBoardSats` is excluded from
 * `totalSats` because boarding coins are not spendable in Ark until the
 * funding transaction reaches the required confirmations; it is surfaced
 * separately as `boardingSats` so the UI can highlight it.
 */
export function getArkBalanceBreakdown(
  balance: ArkBalance | undefined,
  onchainBalance: ArkOnchainBalance | undefined
): ArkBalanceBreakdown {
  const boardingSats = balance?.pendingBoardSats ?? 0
  const allRows: ArkBalanceRow[] = [
    { amountSats: balance?.spendableSats ?? 0, key: 'offchain' },
    { amountSats: balance?.needsRefreshSats ?? 0, key: 'needsRefresh' },
    { amountSats: onchainBalance?.confirmedSats ?? 0, key: 'onchain' },
    { amountSats: onchainBalance?.pendingSats ?? 0, key: 'onchainPending' },
    { amountSats: boardingSats, key: 'pendingBoard' },
    { amountSats: balance?.pendingInRoundSats ?? 0, key: 'pendingInRound' },
    {
      amountSats: balance?.pendingArkoorSendSats ?? 0,
      key: 'pendingArkoorSend'
    },
    {
      amountSats: balance?.pendingLightningSendSats ?? 0,
      key: 'pendingLightningSend'
    },
    {
      amountSats: balance?.claimableLightningReceiveSats ?? 0,
      key: 'claimableLightningReceive'
    },
    { amountSats: balance?.pendingOffboardSats ?? 0, key: 'pendingOffboard' },
    { amountSats: balance?.pendingExitSats ?? 0, key: 'pendingExit' }
  ]
  const rows = allRows.filter((row) => row.amountSats > 0)
  let totalSats = 0
  for (const row of rows) {
    if (row.key !== 'pendingBoard') {
      totalSats += row.amountSats
    }
  }
  return {
    boardingSats,
    rows,
    showBreakdown: rows.some((row) => row.key !== 'offchain'),
    totalSats
  }
}

export function normalizeArkFeeRequest(request: ArkFeeRequest): ArkFeeRequest {
  switch (request.kind) {
    case 'onchain': {
      return { ...request, address: request.address.trim() }
    }
    case 'offboard': {
      return {
        ...request,
        address: request.address.trim(),
        vtxoIds: request.vtxoIds.toSorted()
      }
    }
    case 'refresh': {
      return { ...request, vtxoIds: request.vtxoIds.toSorted() }
    }
    default: {
      return request
    }
  }
}

export function isArkFeeRequestReady(request: ArkFeeRequest): boolean {
  if ('address' in request && request.address.trim().length === 0) {
    return false
  }
  if ('vtxoIds' in request && request.vtxoIds.length === 0) {
    return false
  }
  if ('amountSats' in request && request.amountSats <= 0) {
    return false
  }
  return true
}

export function arkSendFeeRequest(
  draft: ArkDestinationDraft,
  amountSats: number
): ArkFeeRequest {
  if (draft.kind === 'arkoor') {
    return { amountSats, kind: 'arkoor' }
  }
  if (draft.kind === 'onchain') {
    return { address: draft.address, amountSats, kind: 'onchain' }
  }
  return { amountSats, kind: 'lightning' }
}
