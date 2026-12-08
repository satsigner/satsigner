import { create } from 'zustand'

import type { UnlockedSecret } from '@/types/models/Account'
import type { PasswordKey } from '@/utils/accountPasswordEnvelope'

type UnlockedAccountVault = {
  passwordKey: PasswordKey
  secrets: UnlockedSecret[]
}

type AccountVaultSessionState = {
  unlockedVaults: Record<string, UnlockedAccountVault>
  setUnlockedVault: (accountId: string, vault: UnlockedAccountVault) => void
  lockAccountVaultState: (accountId: string) => void
  clearAllUnlockedVaults: () => void
}

/**
 * Pure in-memory session store for unlocked password-protected accounts.
 * Never persisted to disk; cleared whenever an account is locked or the app
 * session tears down.
 */
const useAccountVaultSessionStore = create<AccountVaultSessionState>()(
  (set) => ({
    clearAllUnlockedVaults: () => set({ unlockedVaults: {} }),
    lockAccountVaultState: (accountId) =>
      set((state) => {
        if (!(accountId in state.unlockedVaults)) {
          return state
        }
        const { [accountId]: _, ...rest } = state.unlockedVaults
        return { unlockedVaults: rest }
      }),
    setUnlockedVault: (accountId, vault) =>
      set((state) => ({
        unlockedVaults: {
          ...state.unlockedVaults,
          [accountId]: vault
        }
      })),
    unlockedVaults: {}
  })
)

function getUnlockedVault(accountId: string): UnlockedAccountVault | undefined {
  return useAccountVaultSessionStore.getState().unlockedVaults[accountId]
}

function isAccountVaultUnlocked(accountId: string): boolean {
  return getUnlockedVault(accountId) !== undefined
}

export {
  getUnlockedVault,
  isAccountVaultUnlocked,
  type UnlockedAccountVault,
  useAccountVaultSessionStore
}
