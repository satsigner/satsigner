import type { Draft } from 'immer'
import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'

import { MAX_ACCOUNT_KEY_SLOTS } from '@/config/auth'
import {
  deleteAccount as deleteAccountDb,
  deleteAllAccounts as deleteAllAccountsDb,
  insertAccount as insertAccountDb,
  updateAccountKeys as updateAccountKeysDb,
  updateAccountName as updateAccountNameDb,
  updateDisplayIndexes as updateDisplayIndexesDb,
  updateFullAccount as updateFullAccountDb,
  updateLastSyncedAt as updateLastSyncedAtDb,
  updateSyncStatus as updateSyncStatusDb
} from '@/db/mutations/accounts'
import {
  cascadeAddrLabel,
  cascadeTxLabel,
  cascadeUtxoLabel,
  importLabels as importLabelsDb
} from '@/db/mutations/labels'
import {
  deleteDms as deleteDmsDb,
  insertDms as insertDmsDb,
  markDmsAsRead as markDmsAsReadDb,
  replaceDm as replaceDmDb,
  updateAccountNostr as updateAccountNostrDb,
  updateDmStatus as updateDmStatusDb
} from '@/db/mutations/nostr'
import type { NostrDmStatusPatch } from '@/db/mutations/nostr'
import {
  deleteTags as deleteTagsDb,
  getTags as getTagsDb,
  setTags as setTagsDb
} from '@/db/mutations/tags'
import { upsertSingleTransaction } from '@/db/mutations/transactions'
import { getAccountById, getAccounts } from '@/db/queries/accounts'
import {
  clearAccountStatusHashCache,
  clearAllStatusHashCaches
} from '@/storage/electrumStatusCache'
import { deleteAllKeySecrets, deleteKeySecret } from '@/storage/encrypted'
import { useNostrStore } from '@/store/nostr'
import type { Label } from '@/types/bips/329'
import type { Account, SyncProgress, SyncStatus } from '@/types/models/Account'
import type { NostrAccount, NostrDM } from '@/types/models/Nostr'
import type { Transaction } from '@/types/models/Transaction'
import { createResetKey, dropSeedFromKey } from '@/utils/account'
import {
  applyAddrLabelToAccount,
  applyImportLabelsToAccount,
  applyTxLabelToAccount,
  applyUtxoLabelToAccount
} from '@/utils/accountLabelMemory'
import { createLockedAccountStub } from '@/utils/accountVaultData'
import { sortDmsByCreatedAt } from '@/utils/nostrDms'
import {
  deleteNostrAccountSecretSafe,
  mergeAccountWithCachedNostrSecrets,
  persistAccountSecretsSafe,
  setCachedAccountSecrets
} from '@/utils/nostrSecrets'
import {
  pruneExcludedOutpoints,
  pruneExcludedOutpointsAfterSync
} from '@/utils/utxoList'

/**
 * Wallet sync and address refresh call updateAccount with { ...account, ... } from
 * React state; that snapshot can omit Nostr keys saved a moment earlier. Prefer
 * non-empty Nostr secrets/ids from the store when the incoming payload has blanks.
 */
function mergeNostrForFullAccountReplace(
  existing: NostrAccount,
  incoming: NostrAccount
): NostrAccount {
  return {
    ...existing,
    ...incoming,
    commonNpub: incoming.commonNpub || existing.commonNpub || '',
    commonNsec: incoming.commonNsec || existing.commonNsec || '',
    deviceNpub: incoming.deviceNpub || existing.deviceNpub || '',
    deviceNsec: incoming.deviceNsec || existing.deviceNsec || ''
  }
}

type AccountsState = {
  accounts: Account[]
  tags: string[]
}

type AccountsAction = {
  setAccounts: (accounts: Account[]) => void
  addAccount: (account: Account) => void
  updateAccount: (account: Account) => void
  updateAccountName: (id: Account['id'], newName: string) => void
  updateKeyName: (id: Account['id'], keyIndex: number, newName: string) => void
  updateAccountNostr: (
    id: Account['id'],
    nostr: Partial<Account['nostr']>
  ) => void
  markDmsAsRead: (id: Account['id']) => void
  addAccountDms: (id: Account['id'], dms: NostrDM[]) => void
  updateAccountDmStatus: (
    id: Account['id'],
    dmId: NostrDM['id'],
    patch: NostrDmStatusPatch
  ) => void
  replaceAccountDm: (
    id: Account['id'],
    previousId: NostrDM['id'],
    dm: NostrDM
  ) => void
  removeAccountDms: (id: Account['id'], dmIds: NostrDM['id'][]) => void
  updateAccountBirthday: (id: Account['id'], date: Date | undefined) => void
  setLastSyncedAt: (id: Account['id'], date: Date) => void
  setSyncStatus: (id: Account['id'], syncStatus: SyncStatus) => void
  setSyncProgress: (id: Account['id'], syncProgress: SyncProgress) => void
  deleteAccount: (id: Account['id']) => void
  deleteAccounts: () => Promise<void>
  loadTx: (accountId: Account['id'], tx: Transaction) => void
  getTags: () => string[]
  setTags: (tags: string[]) => void
  deleteTags: () => void
  setAddrLabel: (
    accountId: Account['id'],
    addr: string,
    label: string
  ) => Account | undefined
  setTxLabel: (
    accountId: Account['id'],
    txid: string,
    label: string
  ) => Account | undefined
  setUtxoLabel: (
    accountId: Account['id'],
    txid: string,
    vout: number,
    label: string
  ) => Account | undefined
  importLabels: (accountId: Account['id'], labels: Label[]) => number
  dropSeedFromKey: (
    accountId: Account['id'],
    keyIndex: number
  ) => Promise<{ success: boolean; message: string }>
  resetKey: (accountId: Account['id'], keyIndex: number) => void
  excludeUtxoOutpoints: (accountId: Account['id'], outpoints: string[]) => void
  includeUtxoOutpoints: (accountId: Account['id'], outpoints: string[]) => void
  hydrateUnlockedAccountInStore: (account: Account) => void
  scrubLockedAccountInStore: (accountId: Account['id']) => void
}

type ImmerSet = (fn: (state: Draft<AccountsState>) => void) => void

/**
 * Reload a single account from SQLite and update Zustand state.
 * Used after SQL mutations that change account data.
 */
function reloadAccount(set: ImmerSet, accountId: string): Account | undefined {
  const account = getAccountById(accountId)
  if (!account) {
    return undefined
  }

  const withSecrets = mergeAccountWithCachedNostrSecrets(account)

  set((state) => {
    const idx = state.accounts.findIndex((a) => a.id === accountId)
    if (idx !== -1) {
      state.accounts[idx] = withSecrets
    }
  })
  return withSecrets
}

const useAccountsStore = create<AccountsState & AccountsAction>()(
  immer((set, get) => ({
    accounts: getAccounts().map(mergeAccountWithCachedNostrSecrets),
    addAccount: (account) => {
      void persistAccountSecretsSafe(account.id, account.nostr)
      insertAccountDb(account)
      set((state) => {
        state.accounts.push(account)
      })
    },
    addAccountDms: (id, dms) => {
      const target = get().accounts.find((a) => a.id === id)
      const existing = target?.nostr?.dms
      if (!target || !existing || dms.length === 0) {
        return
      }
      const existingIds = new Set(existing.map((dm) => dm.id))
      const fresh = dms.filter((dm) => !existingIds.has(dm.id))
      if (fresh.length === 0) {
        return
      }
      if (target.passwordProtected) {
        const updated: Account = {
          ...target,
          nostr: {
            ...target.nostr,
            dms: sortDmsByCreatedAt([...target.nostr.dms, ...fresh])
          }
        }
        updateFullAccountDb(updated)
        set((state) => {
          const idx = state.accounts.findIndex((a) => a.id === id)
          if (idx !== -1) {
            state.accounts[idx] = updated
          }
        })
        return
      }
      insertDmsDb(id, fresh)
      set((state) => {
        const account = state.accounts.find((a) => a.id === id)
        if (account?.nostr) {
          account.nostr.dms = sortDmsByCreatedAt([
            ...account.nostr.dms,
            ...fresh
          ])
        }
      })
    },
    deleteAccount: (id) => {
      const account = get().accounts.find((a) => a.id === id)
      if (account) {
        const keySlotCount =
          account.passwordProtected && account.keys.length === 0
            ? MAX_ACCOUNT_KEY_SLOTS
            : account.keys.length
        deleteAllKeySecrets(account.id, keySlotCount)
        void deleteNostrAccountSecretSafe(account.id)
      }
      useNostrStore.getState().removeAccountNostrState(id)
      clearAccountStatusHashCache(id)
      deleteAccountDb(id)
      set((state) => {
        const index = state.accounts.findIndex((a) => a.id === id)
        if (index !== -1) {
          state.accounts.splice(index, 1)
        }
      })
    },
    // Waits for the encrypted key secrets to be gone before it returns, so a
    // wipe is complete when it resolves and a restore can write new secrets
    // under the same account ids without a late delete removing them.
    deleteAccounts: async () => {
      const { accounts } = get()
      await Promise.all(
        accounts.map(async (account) => {
          const keySlotCount =
            account.passwordProtected && account.keys.length === 0
              ? MAX_ACCOUNT_KEY_SLOTS
              : account.keys.length
          await deleteAllKeySecrets(account.id, keySlotCount)
          await deleteNostrAccountSecretSafe(account.id)
        })
      )
      clearAllStatusHashCaches()
      deleteAllAccountsDb()
      set((state) => {
        state.accounts = []
      })
    },
    deleteTags: () => {
      deleteTagsDb()
      set({ tags: [] })
    },
    dropSeedFromKey: async (accountId, keyIndex) => {
      const state = get()
      const account = state.accounts.find((acc) => acc.id === accountId)

      if (!account || !account.keys[keyIndex]) {
        return {
          message: 'Account or key not found',
          success: false
        }
      }

      try {
        const newKey = await dropSeedFromKey(
          accountId,
          account.keys[keyIndex],
          keyIndex
        )
        const updatedKeys = [...account.keys]
        updatedKeys[keyIndex] = newKey
        if (account.passwordProtected) {
          updateFullAccountDb({ ...account, keys: updatedKeys })
        } else {
          updateAccountKeysDb(accountId, updatedKeys)
        }

        set((state) => {
          const accountIndex = state.accounts.findIndex(
            (acc) => acc.id === accountId
          )
          if (accountIndex === -1) {
            throw new Error('Account not found')
          }
          state.accounts[accountIndex].keys[keyIndex] = newKey
        })
        return {
          message: 'Seed dropped successfully',
          success: true
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'unknown reason'
        return {
          message: `Failed to drop seed: ${reason}`,
          success: false
        }
      }
    },
    excludeUtxoOutpoints: (accountId, outpoints) => {
      const account = get().accounts.find((entry) => entry.id === accountId)
      if (!account || outpoints.length === 0) {
        return
      }

      const next = account.excludedUtxoOutpoints
        ? new Set(account.excludedUtxoOutpoints)
        : new Set<string>()
      for (const outpoint of outpoints) {
        next.add(outpoint)
      }
      const excludedUtxoOutpoints = pruneExcludedOutpoints(
        [...next],
        account.utxos
      )
      const updatedAccount: Account = {
        ...account,
        excludedUtxoOutpoints
      }
      updateFullAccountDb(updatedAccount)
      set((state) => {
        const index = state.accounts.findIndex(
          (entry) => entry.id === accountId
        )
        if (index !== -1) {
          state.accounts[index].excludedUtxoOutpoints = excludedUtxoOutpoints
        }
      })
    },
    getTags: () => get().tags,
    hydrateUnlockedAccountInStore: (account) => {
      const withSecrets = mergeAccountWithCachedNostrSecrets(account)
      set((state) => {
        const idx = state.accounts.findIndex((a) => a.id === account.id)
        if (idx !== -1) {
          state.accounts[idx] = withSecrets
        }
      })
    },
    importLabels: (accountId: string, labels: Label[]) => {
      const account = get().accounts.find((a) => a.id === accountId)
      if (account?.passwordProtected) {
        const { account: updated, labelsAdded } = applyImportLabelsToAccount(
          account,
          labels
        )
        updateFullAccountDb(updated)
        set((state) => {
          const idx = state.accounts.findIndex((a) => a.id === accountId)
          if (idx !== -1) {
            state.accounts[idx] = updated
          }
        })
        return labelsAdded
      }
      const labelsAdded = importLabelsDb(accountId, labels)
      reloadAccount(set, accountId)
      return labelsAdded
    },
    includeUtxoOutpoints: (accountId, outpoints) => {
      const account = get().accounts.find((entry) => entry.id === accountId)
      if (!account || outpoints.length === 0) {
        return
      }

      const remove = new Set(outpoints)
      const excludedUtxoOutpoints = (
        account.excludedUtxoOutpoints ?? []
      ).filter((outpoint) => !remove.has(outpoint))
      const updatedAccount: Account = {
        ...account,
        excludedUtxoOutpoints
      }
      updateFullAccountDb(updatedAccount)
      set((state) => {
        const index = state.accounts.findIndex(
          (entry) => entry.id === accountId
        )
        if (index !== -1) {
          state.accounts[index].excludedUtxoOutpoints = excludedUtxoOutpoints
        }
      })
    },
    loadTx: (accountId, tx) => {
      const { accounts } = get()
      const accountIndex = accounts.findIndex(
        (account) => account.id === accountId
      )

      if (accountIndex === -1) {
        return
      }

      const account = accounts[accountIndex]
      const txIndex = account.transactions.findIndex((t) => t.id === tx.id)

      if (txIndex === -1) {
        return
      }

      if (account.passwordProtected) {
        const nextTransactions = [...account.transactions]
        nextTransactions[txIndex] = tx
        updateFullAccountDb({ ...account, transactions: nextTransactions })
      } else {
        upsertSingleTransaction(accountId, tx)
      }
      set((state) => {
        state.accounts[accountIndex].transactions[txIndex] = tx
      })
    },
    markDmsAsRead: (id) => {
      const target = get().accounts.find((account) => account.id === id)
      if (target?.passwordProtected) {
        const updated: Account = {
          ...target,
          nostr: {
            ...target.nostr,
            dms: target.nostr.dms.map((dm) =>
              dm.read === false ? { ...dm, read: true } : dm
            )
          }
        }
        updateFullAccountDb(updated)
        set((state) => {
          const idx = state.accounts.findIndex((account) => account.id === id)
          if (idx !== -1) {
            state.accounts[idx] = updated
          }
        })
        return
      }
      markDmsAsReadDb(id)
      set((state) => {
        const index = state.accounts.findIndex((account) => account.id === id)
        if (index === -1 || !state.accounts[index].nostr) {
          return
        }
        state.accounts[index].nostr.dms = state.accounts[index].nostr.dms.map(
          (dm) => (dm.read === false ? { ...dm, read: true } : dm)
        )
      })
    },
    removeAccountDms: (id, dmIds) => {
      if (dmIds.length === 0) {
        return
      }
      const removed = new Set(dmIds)
      const target = get().accounts.find((a) => a.id === id)
      if (target?.passwordProtected) {
        const updated: Account = {
          ...target,
          nostr: {
            ...target.nostr,
            dms: target.nostr.dms.filter((dm) => !removed.has(dm.id))
          }
        }
        updateFullAccountDb(updated)
        set((state) => {
          const idx = state.accounts.findIndex((a) => a.id === id)
          if (idx !== -1) {
            state.accounts[idx] = updated
          }
        })
        return
      }
      deleteDmsDb(id, dmIds)
      set((state) => {
        const account = state.accounts.find((a) => a.id === id)
        if (!account?.nostr) {
          return
        }
        account.nostr.dms = account.nostr.dms.filter(
          (dm) => !removed.has(dm.id)
        )
      })
    },
    replaceAccountDm: (id, previousId, dm) => {
      const target = get().accounts.find((a) => a.id === id)
      if (target?.passwordProtected) {
        const withoutPrevious = target.nostr.dms.filter(
          (stored) => stored.id !== previousId && stored.id !== dm.id
        )
        const updated: Account = {
          ...target,
          nostr: {
            ...target.nostr,
            dms: sortDmsByCreatedAt([...withoutPrevious, dm])
          }
        }
        updateFullAccountDb(updated)
        set((state) => {
          const idx = state.accounts.findIndex((a) => a.id === id)
          if (idx !== -1) {
            state.accounts[idx] = updated
          }
        })
        return
      }
      replaceDmDb(id, previousId, dm)
      set((state) => {
        const account = state.accounts.find((a) => a.id === id)
        if (!account?.nostr) {
          return
        }
        const withoutPrevious = account.nostr.dms.filter(
          (stored) => stored.id !== previousId && stored.id !== dm.id
        )
        account.nostr.dms = sortDmsByCreatedAt([...withoutPrevious, dm])
      })
    },
    resetKey: (accountId, keyIndex) => {
      const resetKeyData = createResetKey(keyIndex)

      const account = get().accounts.find((a) => a.id === accountId)
      if (!account) {
        return
      }

      deleteKeySecret(accountId, keyIndex)
      const updatedKeys = [...account.keys]
      updatedKeys[keyIndex] = resetKeyData
      if (account.passwordProtected) {
        updateFullAccountDb({ ...account, keys: updatedKeys })
      } else {
        updateAccountKeysDb(accountId, updatedKeys)
      }

      set((state) => {
        const accountIndex = state.accounts.findIndex(
          (acc) => acc.id === accountId
        )
        if (accountIndex === -1) {
          return
        }
        state.accounts[accountIndex].keys[keyIndex] = resetKeyData
      })
    },
    scrubLockedAccountInStore: (accountId) => {
      set((state) => {
        const idx = state.accounts.findIndex((a) => a.id === accountId)
        if (idx === -1) {
          return
        }
        const current = state.accounts[idx]
        state.accounts[idx] = createLockedAccountStub({
          createdAt: current.createdAt,
          displayIndex: current.displayIndex,
          id: current.id,
          name: current.name,
          network: current.network
        })
      })
    },
    setAccounts: (accounts) => {
      const reindexed = accounts.map((account, index) => ({
        ...account,
        displayIndex: index
      }))

      updateDisplayIndexesDb(
        reindexed.map(({ id, displayIndex }) => ({ id, index: displayIndex }))
      )

      set((state) => {
        state.accounts = reindexed
      })
    },
    setAddrLabel: (accountId, addr, label) => {
      const account = get().accounts.find((account) => account.id === accountId)
      if (!account) {
        return undefined
      }
      if (account.passwordProtected) {
        const updated = applyAddrLabelToAccount(account, addr, label)
        updateFullAccountDb(updated)
        set((state) => {
          const idx = state.accounts.findIndex((a) => a.id === accountId)
          if (idx !== -1) {
            state.accounts[idx] = updated
          }
        })
        return updated
      }

      cascadeAddrLabel(accountId, addr, label)
      return reloadAccount(set, accountId)
    },
    setLastSyncedAt: (id, date) => {
      const target = get().accounts.find((account) => account.id === id)
      if (target?.passwordProtected) {
        updateFullAccountDb({ ...target, lastSyncedAt: date })
      } else {
        updateLastSyncedAtDb(id, date)
      }
      set((state) => {
        const index = state.accounts.findIndex((account) => account.id === id)
        if (index !== -1) {
          state.accounts[index].lastSyncedAt = date
        }
      })
    },
    setSyncProgress: (id, syncProgress) => {
      set((state) => {
        const index = state.accounts.findIndex((account) => account.id === id)
        if (index !== -1) {
          state.accounts[index].syncProgress = {
            ...syncProgress
          }
        }
      })
    },
    setSyncStatus: (id, syncStatus) => {
      const target = get().accounts.find((account) => account.id === id)
      if (target?.passwordProtected) {
        updateFullAccountDb({ ...target, syncStatus })
      } else {
        updateSyncStatusDb(id, syncStatus)
      }
      set((state) => {
        const index = state.accounts.findIndex((account) => account.id === id)
        if (index !== -1) {
          state.accounts[index].syncStatus = syncStatus
        }
      })
    },
    setTags: (tags: string[]) => {
      setTagsDb(tags)
      set({ tags })
    },
    setTxLabel: (accountId, txid, label) => {
      const account = get().accounts.find((account) => account.id === accountId)
      if (!account) {
        return undefined
      }
      if (account.passwordProtected) {
        const updated = applyTxLabelToAccount(account, txid, label)
        updateFullAccountDb(updated)
        set((state) => {
          const idx = state.accounts.findIndex((a) => a.id === accountId)
          if (idx !== -1) {
            state.accounts[idx] = updated
          }
        })
        return updated
      }

      cascadeTxLabel(accountId, txid, label)
      return reloadAccount(set, accountId)
    },
    setUtxoLabel: (accountId, txid, vout, label) => {
      const account = get().accounts.find((account) => account.id === accountId)
      if (!account) {
        return undefined
      }
      if (account.passwordProtected) {
        const updated = applyUtxoLabelToAccount(account, txid, vout, label)
        updateFullAccountDb(updated)
        set((state) => {
          const idx = state.accounts.findIndex((a) => a.id === accountId)
          if (idx !== -1) {
            state.accounts[idx] = updated
          }
        })
        return updated
      }

      cascadeUtxoLabel(accountId, txid, vout, label)
      return reloadAccount(set, accountId)
    },
    tags: getTagsDb(),
    updateAccount: (account) => {
      // Merge labels from current state with incoming account to prevent
      // race condition where Nostr labels are overwritten by wallet sync
      const currentAccount = get().accounts.find((a) => a.id === account.id)
      if (!currentAccount) {
        return
      }

      const currentLabels = currentAccount.labels || {}
      const incomingLabels = account.labels || {}
      const mergedLabels = { ...incomingLabels, ...currentLabels }

      const mergedNostr = mergeNostrForFullAccountReplace(
        currentAccount.nostr,
        account.nostr
      )

      const excludedUtxoOutpoints = pruneExcludedOutpointsAfterSync(
        currentAccount.excludedUtxoOutpoints ??
          account.excludedUtxoOutpoints ??
          [],
        account
      )

      // This value is meant to be updated by setAccounts (upon drag reorder), but a race condition
      // between that function call and a stale caller closure could revert the order.
      const { displayIndex } = currentAccount

      const mergedAccount: Account = {
        ...account,
        displayIndex,
        excludedUtxoOutpoints,
        labels: mergedLabels,
        nostr: mergedNostr
      }

      void persistAccountSecretsSafe(mergedAccount.id, mergedAccount.nostr)
      updateFullAccountDb(mergedAccount)

      reloadAccount(set, account.id)
    },
    updateAccountBirthday: (id, date) => {
      const account = get().accounts.find((a) => a.id === id)
      if (!account) {
        return
      }

      const prevTime = account.birthdayDate?.getTime()
      const nextTime = date?.getTime()
      if (prevTime === nextTime) {
        return
      }

      // Clearing the RPC checkpoint forces the next sync to rescan from the
      // new birthday instead of continuing incrementally from the old range.
      const updatedAccount: Account = {
        ...account,
        birthdayDate: date,
        rpcLastBlockHash: undefined
      }
      updateFullAccountDb(updatedAccount)

      set((state) => {
        const index = state.accounts.findIndex((a) => a.id === id)
        if (index !== -1) {
          state.accounts[index].birthdayDate = date
          state.accounts[index].rpcLastBlockHash = undefined
        }
      })
    },
    updateAccountDmStatus: (id, dmId, patch) => {
      const target = get().accounts.find((a) => a.id === id)
      if (target?.passwordProtected) {
        const updated: Account = {
          ...target,
          nostr: {
            ...target.nostr,
            dms: target.nostr.dms.map((stored) =>
              stored.id === dmId ? { ...stored, ...patch } : stored
            )
          }
        }
        updateFullAccountDb(updated)
        set((state) => {
          const idx = state.accounts.findIndex((a) => a.id === id)
          if (idx !== -1) {
            state.accounts[idx] = updated
          }
        })
        return
      }
      updateDmStatusDb(id, dmId, patch)
      set((state) => {
        const account = state.accounts.find((a) => a.id === id)
        const dm = account?.nostr?.dms.find((stored) => stored.id === dmId)
        if (!dm) {
          return
        }
        Object.assign(dm, patch)
      })
    },
    updateAccountName: (id, newName) => {
      updateAccountNameDb(id, newName)
      set((state) => {
        const index = state.accounts.findIndex((account) => account.id === id)
        if (index !== -1) {
          state.accounts[index].name = newName
        }
      })
    },
    updateAccountNostr: (id, nostr) => {
      const target = get().accounts.find((account) => account.id === id)
      const prev = target?.nostr
      const base: NostrAccount = prev ?? {
        autoSync: false,
        commonNpub: '',
        commonNsec: '',
        dms: [],
        lastUpdated: new Date(),
        relays: [],
        syncStart: new Date(),
        trustedMemberDevices: []
      }
      const nextNostr: NostrAccount = {
        ...base,
        ...nostr
      }

      if (
        nostr.commonNsec !== undefined ||
        nostr.deviceNsec !== undefined ||
        nostr.deviceMnemonic !== undefined
      ) {
        setCachedAccountSecrets(id, {
          commonNsec: nextNostr.commonNsec || '',
          deviceMnemonic: nextNostr.deviceMnemonic,
          deviceNsec: nextNostr.deviceNsec
        })
        void persistAccountSecretsSafe(id, nextNostr)
      }

      if (target?.passwordProtected) {
        updateFullAccountDb({ ...target, nostr: nextNostr })
      } else {
        updateAccountNostrDb(id, nostr)
      }
      set((state) => {
        const index = state.accounts.findIndex((account) => account.id === id)
        if (index === -1) {
          return
        }
        state.accounts[index].nostr = nextNostr
      })
    },
    updateKeyName: (id, keyIndex, newName) => {
      const account = get().accounts.find((a) => a.id === id)
      if (!account) {
        return
      }

      const updatedKeys = [...account.keys]
      if (updatedKeys[keyIndex]) {
        updatedKeys[keyIndex] = { ...updatedKeys[keyIndex], name: newName }
        if (account.passwordProtected) {
          updateFullAccountDb({ ...account, keys: updatedKeys })
        } else {
          updateAccountKeysDb(id, updatedKeys)
        }
      }

      set((state) => {
        const index = state.accounts.findIndex((account) => account.id === id)
        if (index === -1) {
          return
        }
        state.accounts[index].keys[keyIndex].name = newName
      })
    }
  }))
)

export { useAccountsStore }
