import {
  createArkWallet,
  fetchArkOnchainFeeRates,
  fetchArkRecoveryState,
  isArkWalletOpen,
  openArkWallet,
  releaseAllArkWallets
} from '@/api/ark'
import { ARK_WALLET_LOCKED, ARK_WALLET_QUERY_KEY } from '@/constants/ark'
import { queryClient } from '@/lib/queryClient'
import { t } from '@/locales'
import { forgetAllArkNotificationSubscriptions } from '@/services/arkNotificationSubscriptions'
import { ensureArkDatadir } from '@/storage/arkDatadir'
import { getArkMnemonic } from '@/storage/encrypted'
import { getArkAccountOrThrow, useArkStore } from '@/store/ark'
import { useAuthStore } from '@/store/auth'
import type {
  ArkAccount,
  ArkRecoveryIssue,
  ArkWalletArgs
} from '@/types/models/Ark'
import { isAppLocked } from '@/utils/appLifecycle'
import { getArkServer } from '@/utils/ark'
import { ArkSeedInUseError } from '@/utils/arkError'
import { getArkOnchainWalletIdentity } from '@/utils/arkOnchainWallet'
import type { ArkOnchainWalletIdentity } from '@/utils/arkOnchainWallet'
import { devLog, devStep } from '@/utils/devConsole'
import { normalizeMnemonic } from '@/utils/seed'

// Locking released every wallet. A caller still running from that session
// must not open or create one again behind the PIN screen. Checked right
// before the provider call, which from then on cancels with a later lock.
function throwIfAppLocked(): void {
  if (isAppLocked(useAuthStore.getState())) {
    throw new Error(ARK_WALLET_LOCKED)
  }
}

type ArkSeedOwner = Pick<ArkAccount, 'network' | 'serverId'> & {
  mnemonic: string
}

function getSameServerArkAccounts({
  network,
  serverId
}: Pick<ArkAccount, 'network' | 'serverId'>): ArkAccount[] {
  return useArkStore
    .getState()
    .accounts.filter(
      (account) => account.network === network && account.serverId === serverId
    )
}

async function findArkSeedHolder(
  candidates: ArkAccount[],
  mnemonic: string
): Promise<ArkAccount | undefined> {
  // A wallet whose seed cannot be read cannot run, so it holds nothing.
  const storedMnemonics = await Promise.all(
    candidates.map((account) => getArkMnemonic(account.id).catch(() => null))
  )
  const seed = normalizeMnemonic(mnemonic)
  return candidates.find((_account, index) => {
    const stored = storedMnemonics[index]
    return !!stored && normalizeMnemonic(stored) === seed
  })
}

// Wallets made before same-seed wallets were refused may share a seed. The
// first one in the list always runs, so the same one opens on every start.
function findEarlierArkSeedHolder(
  account: ArkAccount,
  mnemonic: string
): Promise<ArkAccount | undefined> {
  if (isArkWalletOpen(account.serverId, account.id)) {
    return Promise.resolve(undefined)
  }
  const sameServerAccounts = getSameServerArkAccounts(account)
  const position = sameServerAccounts.findIndex(({ id }) => id === account.id)
  if (position <= 0) {
    return Promise.resolve(undefined)
  }
  return findArkSeedHolder(sameServerAccounts.slice(0, position), mnemonic)
}

async function getArkMnemonicOrThrow(accountId: string): Promise<string> {
  const mnemonic = await getArkMnemonic(accountId)
  if (!mnemonic) {
    throw new Error('Ark mnemonic not found in secure storage')
  }
  return mnemonic
}

export async function fetchArkOnchainWalletIdentity(
  accountId: string
): Promise<ArkOnchainWalletIdentity> {
  const { network } = getArkAccountOrThrow(accountId)
  const mnemonic = await getArkMnemonicOrThrow(accountId)
  return getArkOnchainWalletIdentity(mnemonic, network)
}

// The account may have been deleted or wiped while its wallet was opening.
function saveRecoveryIssue(accountId: string, issue: ArkRecoveryIssue): void {
  const { accounts, setRecoveryIssue } = useArkStore.getState()
  if (accounts.some(({ id }) => id === accountId)) {
    setRecoveryIssue(accountId, issue)
  }
}

/**
 * Saves what the wallet says about funds it could not bring back from its
 * seed, and returns whether it still brings some back.
 */
export async function checkArkRecovery(accountId: string): Promise<boolean> {
  const { serverId } = getArkAccountOrThrow(accountId)
  const { isPending, issue } = await fetchArkRecoveryState(serverId, accountId)
  if (issue) {
    saveRecoveryIssue(accountId, issue)
  }
  return isPending
}

export async function ensureArkWalletOpen(accountId: string): Promise<true> {
  const account = getArkAccountOrThrow(accountId)

  const server = getArkServer(account.network, account.serverId)
  if (!server) {
    throw new Error('Ark server configuration missing')
  }

  const mnemonic = await getArkMnemonicOrThrow(accountId)
  const seedHolder = await findEarlierArkSeedHolder(account, mnemonic)
  if (seedHolder) {
    throw new ArkSeedInUseError(seedHolder.name)
  }

  const datadir = await ensureArkDatadir(accountId)
  await devStep('ark', `open wallet ${account.name}`)
  throwIfAppLocked()
  await openArkWallet({
    accountId,
    datadir,
    mnemonic,
    onRecoveryIssue: (issue) => saveRecoveryIssue(accountId, issue),
    server
  })
  devLog('ark', `wallet open ${account.name}`)
  return true
}

/**
 * Refuses a new Ark wallet on a seed that an existing one already uses on the
 * same Ark server. Both would act on the same VTXOs.
 */
export async function assertArkSeedUnused({
  mnemonic,
  network,
  serverId
}: ArkSeedOwner): Promise<void> {
  const holder = await findArkSeedHolder(
    getSameServerArkAccounts({ network, serverId }),
    mnemonic
  )
  if (holder) {
    throw new Error(t('ark.account.error.seedInUse', { name: holder.name }))
  }
}

export async function createArkWalletWhileUnlocked(
  args: ArkWalletArgs
): Promise<void> {
  throwIfAppLocked()
  const { clearRecoveryIssue, setRecoveryIssue } = useArkStore.getState()
  try {
    await createArkWallet({
      ...args,
      onRecoveryIssue: (issue) => setRecoveryIssue(args.accountId, issue)
    })
  } catch (error) {
    clearRecoveryIssue(args.accountId)
    throw error
  }
}

/**
 * Next-block fee rate on the Ark account's own network, read from its
 * on-chain wallet. The app-wide estimate follows the selected network, which
 * an Ark account need not share. Null when the estimate is unavailable.
 */
export function fetchArkNextBlockFeeRate(
  accountId: string
): Promise<number | null> {
  const { serverId } = getArkAccountOrThrow(accountId)
  return fetchArkOnchainFeeRates(serverId, accountId).then(
    (rates) => rates.fastSatPerVb,
    () => null
  )
}

/**
 * Releases every open Ark wallet. The subscriptions and the cached "wallet is
 * open" answers go too, so the next session opens each wallet again.
 */
export async function releaseAllArkWalletsAndSubscriptions(): Promise<void> {
  try {
    forgetAllArkNotificationSubscriptions()
    queryClient.removeQueries({ queryKey: ARK_WALLET_QUERY_KEY })
  } finally {
    // Even when a native unsubscribe throws, every daemon must still stop.
    await releaseAllArkWallets()
  }
}
