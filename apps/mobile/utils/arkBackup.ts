import { releaseArkWallet } from '@/api/ark'
import { deleteArkLabelsByAccount, setArkLabel } from '@/db/mutations/arkLabels'
import { getArkLabelsByAccount } from '@/db/queries/arkLabels'
import { queryClient } from '@/lib/queryClient'
import { forgetArkNotificationSubscription } from '@/services/arkNotificationSubscriptions'
import { deleteArkDatadir } from '@/storage/arkDatadir'
import { getArkMnemonic } from '@/storage/encrypted'
import { useArkStore } from '@/store/ark'
import { useArkExitClaimsStore } from '@/store/arkExitClaims'
import { useArkSwapsStore } from '@/store/arkSwaps'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Label } from '@/types/bips/329'
import type {
  ArkAccount,
  ArkAccountStats,
  ArkBalance
} from '@/types/models/Ark'
import { clearArkDerivedAddresses } from '@/utils/arkAddress'

export type ArkBackupSection = {
  accounts: ArkAccount[]
  autoBoardDisabledIds?: string[]
  balances?: Record<string, ArkBalance | undefined>
  boardFundingTxids?: string[]
  labels?: Record<string, Record<string, Label>>
  mnemonics?: Record<string, string | null>
  stats?: Record<string, ArkAccountStats | undefined>
}

export async function collectArkBackup(): Promise<ArkBackupSection> {
  const { accounts, autoBoardDisabledIds, balances, boardFundingTxids, stats } =
    useArkStore.getState()
  const mnemonics = Object.fromEntries(
    await Promise.all(
      accounts.map(async (account) => [
        account.id,
        await getArkMnemonic(account.id)
      ])
    )
  )
  const labels = Object.fromEntries(
    accounts.map((account) => [account.id, getArkLabelsByAccount(account.id)])
  )
  return {
    accounts,
    autoBoardDisabledIds,
    balances,
    boardFundingTxids,
    labels,
    mnemonics,
    stats
  }
}

export function restoreArkStoreFromBackup(
  data: ArkBackupSection | undefined
): void {
  const store = useArkStore.getState()
  const { recoveryNotices } = store
  store.clearAllData()
  useArkSwapsStore.getState().clearAllData()
  useArkExitClaimsStore.getState().clearAllData()
  // Clearing the board intents would let a saved draft paying a board address
  // broadcast without the Ark server cosigning it, so the drafts go too.
  useTransactionBuilderStore.getState().clearAllData()
  if (!data) {
    return
  }
  for (const account of data.accounts ?? []) {
    store.addAccount(account)
    // An account already on this device keeps its Ark wallet, which may not
    // report the issue again.
    const notice = recoveryNotices[account.id]
    if (notice) {
      store.setRecoveryIssue(account.id, notice.issue)
    }
    if (notice?.isDismissed) {
      store.dismissRecoveryIssue(account.id)
    }
  }
  if (data.balances) {
    for (const [accountId, balance] of Object.entries(data.balances)) {
      if (balance) {
        store.updateBalance(accountId, balance)
      }
    }
  }
  if (data.stats) {
    for (const [accountId, stats] of Object.entries(data.stats)) {
      if (stats) {
        store.updateStats(accountId, stats)
      }
    }
  }
  for (const txid of data.boardFundingTxids ?? []) {
    store.addBoardFundingTxid(txid)
  }
  for (const accountId of data.autoBoardDisabledIds ?? []) {
    store.setAutoBoardEnabled(accountId, false)
  }
}

export function restoreArkLabelsFromBackup(
  labels: Record<string, Record<string, Label>> | undefined,
  leftoverAccountIds: string[],
  restoredAccountIds: string[]
): void {
  for (const accountId of leftoverAccountIds) {
    deleteArkLabelsByAccount(accountId)
  }
  for (const accountId of restoredAccountIds) {
    deleteArkLabelsByAccount(accountId)
    const accountLabels = labels?.[accountId] ?? {}
    for (const label of Object.values(accountLabels)) {
      if (!label.ref || !label.type) {
        continue
      }
      setArkLabel(accountId, label.ref, label.type, label.label)
    }
  }
}

export function prepareArkMnemonics(
  mnemonics: Record<string, string | null> | undefined
): { accountId: string; mnemonic: string }[] {
  if (!mnemonics) {
    return []
  }
  return Object.entries(mnemonics)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([accountId, mnemonic]) => ({ accountId, mnemonic }))
}

export function releaseArkWalletsForRestore(
  accounts: Pick<ArkAccount, 'id' | 'serverId'>[]
): void {
  for (const account of accounts) {
    forgetArkNotificationSubscription(account.id)
    releaseArkWallet(account.serverId, account.id)
    clearArkDerivedAddresses(account.id)
    queryClient.removeQueries({
      predicate: (query) =>
        query.queryKey[0] === 'ark' && query.queryKey.includes(account.id)
    })
  }
}

/**
 * Restored Ark wallets rebuild from their mnemonic. Legacy backups may still
 * carry sqlite datadirs; those are stale (spent or refreshed VTXOs) and are
 * never written back.
 */
export async function deleteLeftoverArkDatadirs(
  leftoverAccountIds: string[]
): Promise<void> {
  await Promise.all(
    leftoverAccountIds.map((accountId) =>
      deleteArkDatadir(accountId).catch(() => undefined)
    )
  )
}
