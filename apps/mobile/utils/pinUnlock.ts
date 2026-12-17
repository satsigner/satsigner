import { getKeySecret } from '@/storage/encrypted'
import { useAccountsStore } from '@/store/accounts'
import { useAuthStore } from '@/store/auth'
import type { EncryptedKeySecret } from '@/types/models/Account'
import { getStoredAuthMode } from '@/utils/pin'
import type { AuthMode } from '@/utils/pin'
import {
  commitPinMaterial,
  getCommittedPinDigest,
  migratePinKdfIfNeeded,
  preparePinMaterial,
  recoverWorkingPinDigest
} from '@/utils/pinKdf'
import {
  applyPendingPinRekey,
  clearPinRekeyJournal,
  clearPinRekeyJournalFor,
  hasPendingPinRekey
} from '@/utils/pinRekey'
import { setSessionPinDigest } from '@/utils/pinSession'
import { reEncryptPinBoundSecrets } from '@/utils/reEncryptPinSecrets'

async function getFirstEncryptedKeyProbe(): Promise<EncryptedKeySecret | null> {
  const { accounts } = useAccountsStore.getState()
  for (const account of accounts) {
    for (const key of account.keys) {
      try {
        const stored = await getKeySecret(account.id, key.index)
        if (stored?.secret && stored.iv) {
          return stored
        }
      } catch {
        // Ignore unreadable slots so a valid sibling key can still serve as probe.
      }
    }
  }
  return null
}

/**
 * Freeze the AES key for this unlocked session, recovering a crashed KDF
 * upgrade. While a re-key journal is unsettled no probe may promote a digest:
 * the session takes the keychain's digest, which the journal settles every
 * secret on. Fails the unlock rather than bind a digest the keychain lacks.
 */
async function bindSessionPinDigest(
  pin: string,
  salt: string,
  storedDigest: string
): Promise<void> {
  const rekeyPending = await hasPendingPinRekey().catch(() => true)
  if (rekeyPending) {
    setSessionPinDigest((await getCommittedPinDigest()) ?? storedDigest)
    return
  }
  const probe = await getFirstEncryptedKeyProbe()
  const digest = await recoverWorkingPinDigest(pin, salt, storedDigest, probe)
  setSessionPinDigest(digest)
}

/**
 * Upgrade the stored digest to the current best KDF (re-encrypting every
 * PIN-bound secret) when it predates it. A migration failure must not lock the
 * user out of this session: it stays verified under the old config and retries
 * on the next unlock. Returns the upgraded digest, or null when none ran.
 */
async function migrateStoredPinKdf(
  pin: string,
  salt: string,
  storedDigest: string
): Promise<string | null> {
  try {
    const upgradedDigest = await migratePinKdfIfNeeded(
      pin,
      salt,
      storedDigest,
      (oldDigest, newDigest) =>
        reEncryptPinBoundSecrets(
          oldDigest,
          newDigest,
          useAccountsStore.getState().accounts
        )
    )
    if (upgradedDigest) {
      // A journal left behind matches the committed digest, so the next PIN
      // check clears it.
      await clearPinRekeyJournalFor(upgradedDigest).catch(() => undefined)
    }
    return upgradedDigest
  } catch {
    await applyPendingPinRekey().catch(() => undefined)
    return null
  }
}

async function finalizePinAuthSuccess(
  pin: string,
  salt: string,
  storedDigest: string,
  onSuccess: () => void | Promise<void>
): Promise<void> {
  const upgradedDigest = await migrateStoredPinKdf(pin, salt, storedDigest)
  if (upgradedDigest) {
    setSessionPinDigest(upgradedDigest)
  } else {
    await bindSessionPinDigest(pin, salt, storedDigest)
  }
  await onSuccess()
}

/**
 * After a duress unlock the duress PIN becomes the main PIN, as the duress
 * setup screen tells the user. The wipe already removed the secrets, so there
 * is nothing to re-encrypt.
 */
async function promoteDuressPin(pin: string): Promise<void> {
  const authMode: AuthMode =
    (await getStoredAuthMode().catch(() => null)) ??
    useAuthStore.getState().authMode
  const material = await preparePinMaterial(pin, authMode)
  await commitPinMaterial(material)
  await clearPinRekeyJournal().catch(() => undefined)
  setSessionPinDigest(material.digest)
}

export { finalizePinAuthSuccess, getFirstEncryptedKeyProbe, promoteDuressPin }
