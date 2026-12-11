import type { fetchLndNodeDashboard } from '@/api/lightning'
import type { Label } from '@/types/bips/329'
import type { ArkMovement } from '@/types/models/Ark'
import type { LNDChannel, LNDGetInfoChain } from '@/types/models/Lightning'
import type { Network } from '@/types/settings/blockchain'
import {
  getArkMovementLabelRef,
  selectArkTransactions
} from '@/utils/arkMovement'

export type CachedLndDashboard = Awaited<
  ReturnType<typeof fetchLndNodeDashboard>
>

export function countArkTransactionLabels(
  movements: ArkMovement[],
  labels: Record<string, Label>
): { labeled: number; total: number } {
  const txMovements = selectArkTransactions(movements)
  const labeled = txMovements.filter((movement) => {
    const entry = labels[getArkMovementLabelRef(movement)]
    return entry?.type === 'tx' && entry.label.trim().length > 0
  }).length
  return { labeled, total: txMovements.length }
}

export function computeLightningDashboardBalance(
  channels: LNDChannel[] | undefined,
  cachedBalance: CachedLndDashboard['balance'] | undefined
): {
  balanceSats: number
  channelSats: number
  localSats: number
  onchainSats: number
  remoteSats: number
} {
  const list = channels ?? []
  const localSats = list.reduce(
    (sum, channel) => sum + Number(channel.local_balance ?? 0),
    0
  )
  const remoteSats = list.reduce(
    (sum, channel) => sum + Number(channel.remote_balance ?? 0),
    0
  )
  const onchainSats = Number(cachedBalance?.onchain_balance ?? 0)
  const channelSats =
    channels !== undefined
      ? localSats
      : Number(cachedBalance?.channel_balance ?? 0)
  return {
    balanceSats: onchainSats + channelSats,
    channelSats,
    localSats,
    onchainSats,
    remoteSats
  }
}

export function doesLndMatchNetwork(
  chains: LNDGetInfoChain[] | undefined,
  selectedNetwork: Network
): boolean {
  if (!chains || chains.length === 0) {
    return selectedNetwork === 'bitcoin'
  }
  const expectedLndNetwork =
    selectedNetwork === 'bitcoin' ? 'mainnet' : selectedNetwork
  return chains.some(
    (entry) => entry.network.toLowerCase() === expectedLndNetwork
  )
}
