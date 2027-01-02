import type { ManualService } from '@/store/serviceAccess'
import type { ArkBalance, ArkOnchainBalance } from '@/types/models/Ark'

const SERVICE_PATHS: [RegExp, ManualService][] = [
  [/^\/signer\/ark(\/|$)/, 'ark'],
  [/^\/signer\/lightning(\/|$)/, 'lightning'],
  [/^\/signer\/nostr(\/|$)/, 'nostr'],
  [/^\/signer\/bitcoin\/account\/[^/]+\/settings\/nostr(\/|$)/, 'nostr']
]

/** The service a screen loads its data from, if it has one of its own. */
export function getManualServiceForPath(path: string) {
  return SERVICE_PATHS.find(([pattern]) => pattern.test(path))?.[1]
}

/**
 * Funds that need the Ark server or chain to settle, or VTXOs that expire
 * unless renewed. Such a wallet opens even in manual connection mode: left
 * closed it could lose them.
 */
export function hasUnsettledArkFunds(
  balance: ArkBalance | undefined,
  onchainBalance: ArkOnchainBalance | undefined
) {
  const unsettledSats = [
    balance?.claimableLightningReceiveSats,
    balance?.needsRefreshSats,
    balance?.pendingArkoorSendSats,
    balance?.pendingBoardSats,
    balance?.pendingExitSats,
    balance?.pendingInRoundSats,
    balance?.pendingLightningSendSats,
    balance?.pendingOffboardSats,
    onchainBalance?.pendingSats
  ]
  return unsettledSats.some((sats) => (sats ?? 0) > 0)
}
