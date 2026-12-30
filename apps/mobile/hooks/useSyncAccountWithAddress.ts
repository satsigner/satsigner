import { useState } from 'react'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { fetchAddressSnapshot } from '@/api/addressSync'
import {
  ElectrumUnreachableError,
  assertElectrumReachable
} from '@/api/electrumReachability'
import { markServerConnectionFailed } from '@/hooks/useVerifyConnection'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { usePriceStore } from '@/store/price'
import type { Account } from '@/types/models/Account'
import type { Currency } from '@/types/models/Blockchain'
import type { Transaction } from '@/types/models/Transaction'
import { throwIfAborted } from '@/utils/abortSignal'
import { updateAccountObjectLabels } from '@/utils/account'
import {
  settleCancelledAddressSync,
  startAddressSync
} from '@/utils/accountSyncRuns'
import { hasSameAddresses } from '@/utils/address'
import {
  applyAddressSnapshot,
  combineAddressAmounts
} from '@/utils/addressSync'
import { decryptAccountKeySecrets } from '@/utils/decryption'
import { formatTimestamp } from '@/utils/format'
import { parseAddressDescriptorToAddress } from '@/utils/parse'
import { resolveHistoricalPrices } from '@/utils/resolveHistoricalPrices'
import { reportSyncFailure } from '@/utils/syncFailureToasts'
import type { SyncErrorReporter } from '@/utils/syncFailureToasts'

// Convert timestamps to Date objects and collect unix timestamps
// Skip transactions that already have a cached price — they are immutable
function collectUnpricedTimestamps(
  transactions: Transaction[],
  fiatCurrency: Currency
) {
  const timestamps: number[] = []
  for (const transaction of transactions) {
    if (transaction.prices?.[fiatCurrency] !== undefined) {
      continue
    }
    if (!transaction.timestamp) {
      continue
    }
    let date: Date
    if (typeof transaction.timestamp === 'string') {
      date = new Date(transaction.timestamp)
    } else if (transaction.timestamp instanceof Date) {
      date = transaction.timestamp
    } else {
      continue
    }

    if (!Number.isNaN(date.getTime())) {
      transaction.timestamp = date
      timestamps.push(formatTimestamp(date))
    } else {
      transaction.timestamp = undefined
    }
  }
  return timestamps
}

async function fetchHistoricalPrices(
  fiatCurrency: Currency,
  uniqueTimestamps: number[]
) {
  const emptyPrices: Record<number, number> = {}
  if (uniqueTimestamps.length === 0) {
    return emptyPrices
  }
  return await resolveHistoricalPrices(fiatCurrency, uniqueTimestamps).catch(
    () => {
      toast.error(t('account.sync.historicalPricesFailed'))
      return emptyPrices
    }
  )
}

function applyHistoricalPrices(
  updatedAccount: Account,
  priceTimestamps: Record<number, number>,
  fiatCurrency: Currency
) {
  for (let i = 0; i < updatedAccount.transactions.length; i += 1) {
    const transaction = updatedAccount.transactions[i]
    if (!transaction.timestamp || !(transaction.timestamp instanceof Date)) {
      continue
    }

    const unixTimestamp = formatTimestamp(transaction.timestamp)
    const price = priceTimestamps[unixTimestamp]

    if (price === undefined) {
      continue
    }

    const newTransaction = {
      ...updatedAccount.transactions[i],
      prices: { ...transaction.prices, [fiatCurrency]: price }
    }

    const newTransactions = [...updatedAccount.transactions]
    newTransactions[i] = newTransaction

    const newAccount = {
      ...updatedAccount,
      transactions: newTransactions
    }

    Object.assign(updatedAccount, newAccount)
  }
}

function findStoredAccount(id: Account['id']) {
  return useAccountsStore.getState().accounts.find((entry) => entry.id === id)
}

async function syncUntilAddressesSettle(
  account: Account,
  syncAddresses: (latest: Account) => Promise<Account | null>,
  saveAccount: (synced: Account) => void
): Promise<Account | null> {
  const latest = findStoredAccount(account.id) ?? account
  const syncedAccount = await syncAddresses(latest)
  if (!syncedAccount) {
    return null
  }

  // Other addresses were saved, or the account was locked, during the sync.
  const current = findStoredAccount(account.id)
  if (current && !hasSameAddresses(current.addresses, latest.addresses)) {
    return current.keys.length > 0
      ? syncUntilAddressesSettle(current, syncAddresses, saveAccount)
      : current
  }

  saveAccount(syncedAccount)
  return syncedAccount
}

// Hook required because bdk does not support address descriptor
function useSyncAccountWithAddress() {
  const [setSyncStatus, updateAccount, setSyncProgress] = useAccountsStore(
    useShallow((state) => [
      state.setSyncStatus,
      state.updateAccount,
      state.setSyncProgress
    ])
  )

  const [backend, network, url] = useBlockchainStore(
    useShallow((state) => {
      const { server } = state.configs[state.selectedNetwork]
      return [server.backend, server.network, server.url]
    })
  )

  const [loading, setLoading] = useState(false)

  async function syncAccountWithAddressDescriptor(
    account: Account,
    addressDescriptor: string,
    reportError: SyncErrorReporter,
    signal: AbortSignal
  ): Promise<Account | null> {
    setLoading(true)
    setSyncStatus(account.id, 'syncing')

    let updatedAccount: Account = {
      ...account,
      syncStatus: 'syncing',
      transactions: [...account.transactions]
    }

    const progress = {
      tasksDone: account.syncProgress?.tasksDone ?? 0,
      totalTasks: account.syncProgress?.totalTasks ?? 0
    }
    function reportProgress(done: number, added: number) {
      progress.tasksDone += done
      progress.totalTasks += added
      setSyncProgress(account.id, { ...progress })
    }

    try {
      throwIfAborted(signal)
      if (backend === 'electrum') {
        await assertElectrumReachable(url)
      }
      const address = parseAddressDescriptorToAddress(addressDescriptor)
      const snapshot = await fetchAddressSnapshot(
        { backend, network, url },
        address,
        account.transactions,
        reportProgress,
        signal
      )
      throwIfAborted(signal)

      updatedAccount = applyAddressSnapshot(
        updatedAccount,
        address,
        network,
        snapshot
      )
      updatedAccount.syncProgress = { ...progress }
      updatedAccount = updateAccountObjectLabels(updatedAccount)

      const { fiatCurrency } = usePriceStore.getState()

      const timestamps = collectUnpricedTimestamps(
        updatedAccount.transactions,
        fiatCurrency
      )
      const uniqueTimestamps = [...new Set(timestamps)]
      const priceTimestamps = await fetchHistoricalPrices(
        fiatCurrency,
        uniqueTimestamps
      )
      throwIfAborted(signal)
      applyHistoricalPrices(updatedAccount, priceTimestamps, fiatCurrency)

      updatedAccount.syncStatus = 'synced'
      updatedAccount.lastSyncedAt = new Date()

      setLoading(false)

      return updatedAccount
    } catch (error) {
      if (signal.aborted) {
        settleCancelledAddressSync(account.id, signal)
        setLoading(false)
        return null
      }
      if (error instanceof ElectrumUnreachableError) {
        void markServerConnectionFailed(error.url)
      }
      setSyncStatus(account.id, 'error')
      setLoading(false)
      reportError(account.name ?? account.id, error)
      return {
        ...updatedAccount,
        syncStatus: 'error'
      }
    }
  }

  async function decryptAccountAddressDescriptors(
    account: Account
  ): Promise<string[]> {
    const secrets = await decryptAccountKeySecrets(account)
    return secrets
      .map((secret) => secret.externalDescriptor || '')
      .filter((descriptor) => descriptor.startsWith('addr'))
  }

  async function syncAddresses(
    latest: Account,
    reportError: SyncErrorReporter,
    signal: AbortSignal
  ): Promise<Account | null> {
    const addressDescriptors = await decryptAccountAddressDescriptors(latest)
    const initialSyncProgress = { tasksDone: 0, totalTasks: 0 }
    setSyncProgress(latest.id, initialSyncProgress)

    // The totals are summed address by address from what the server returns.
    let updatedAccount: Account = {
      ...latest,
      summary: {
        ...latest.summary,
        balance: 0,
        numberOfAddresses: addressDescriptors.length,
        satsInMempool: 0
      },
      syncProgress: initialSyncProgress
    }

    for (const addressDescriptor of addressDescriptors) {
      const updatedData = await syncAccountWithAddressDescriptor(
        updatedAccount,
        addressDescriptor,
        reportError,
        signal
      )
      if (!updatedData) {
        return null
      }
      // A failed sync keeps what the account showed before it.
      if (updatedData.syncStatus === 'error') {
        return {
          ...(findStoredAccount(latest.id) ?? latest),
          syncStatus: 'error'
        }
      }
      updatedAccount = updatedData
    }

    const transactions = combineAddressAmounts(updatedAccount)
    return {
      ...updatedAccount,
      summary: {
        ...updatedAccount.summary,
        numberOfTransactions: transactions.length,
        numberOfUtxos: updatedAccount.utxos.length
      },
      transactions
    }
  }

  function syncAccountWithAddress(
    account: Account,
    reportError: SyncErrorReporter = reportSyncFailure
  ) {
    const signal = startAddressSync(account.id)
    return syncUntilAddressesSettle(
      account,
      (latest) => syncAddresses(latest, reportError, signal),
      updateAccount
    )
  }

  return {
    loading,
    syncAccountWithAddress
  }
}

export default useSyncAccountWithAddress
