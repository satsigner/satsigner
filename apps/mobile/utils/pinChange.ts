import { DURESS_PIN_KEY, PIN_KEY } from '@/config/auth'
import { getItem } from '@/storage/encrypted'
import { useAuthStore } from '@/store/auth'
import { getStoredAuthMode, getStoredPinLength } from '@/utils/pin'
import type { AuthMode } from '@/utils/pin'
import {
  applyPendingPinKdfCommit,
  commitPinMaterial,
  discardPendingPinKdfCommit,
  getPendingPinKdfCommitDigest,
  pinMatchesDuressDigest,
  preparePinMaterial
} from '@/utils/pinKdf'
import type { PinMaterial } from '@/utils/pinKdf'
import { applyPendingPinRekey, clearPinRekeyJournalFor } from '@/utils/pinRekey'
import { getSessionPinDigest, setSessionPinDigest } from '@/utils/pinSession'
import { isCurrentPinRequired } from '@/utils/pinSetup'

type PinChangeRequest = {
  authMode?: AuthMode
  currentPin: string
  newPin: string
}

type PinChangeResult =
  | 'changed'
  | 'currentPinRejected'
  | 'duressCleared'
  | 'duressClearFailed'
  | 'matchesDuress'
  | 'reEncryptFailed'

/**
 * Decides a commit that threw by what actually landed. Once the stored PIN or
 * the commit journal holds the new digest the change is done: the next PIN
 * check applies the journal before it settles the re-key journal. Otherwise
 * the commit journal is dropped first, so it can never apply after the moved
 * secrets go back to the old PIN.
 *
 * A failed read throws instead: rolling back while the new digest may already
 * be stored would lock the user out. Both journals stay for the next PIN
 * check to settle.
 */
async function settleFailedCommit(material: PinMaterial): Promise<boolean> {
  await applyPendingPinKdfCommit().catch(() => undefined)
  const storedDigest = await getItem(PIN_KEY)
  if (storedDigest === material.digest) {
    setSessionPinDigest(material.digest)
    await clearPinRekeyJournalFor(material.digest).catch(() => undefined)
    return true
  }
  const journaledDigest = await getPendingPinKdfCommitDigest()
  if (journaledDigest === material.digest) {
    setSessionPinDigest(material.digest)
    return true
  }
  await discardPendingPinKdfCommit()
  await applyPendingPinRekey().catch(() => undefined)
  return false
}

async function commitOrRollBack(material: PinMaterial): Promise<boolean> {
  try {
    await commitPinMaterial(material)
  } catch {
    return settleFailedCommit(material)
  }
  await clearPinRekeyJournalFor(material.digest).catch(() => undefined)
  return true
}

function isCurrentPinAccepted(currentPin: string): Promise<boolean> {
  const authState = useAuthStore.getState()
  if (!isCurrentPinRequired(authState)) {
    return Promise.resolve(true)
  }
  return authState.validatePin(currentPin)
}

/**
 * Returns null only when no PIN exists yet (first-time setup). Keychain read
 * errors propagate so changePin never skips secret re-encryption on a read glitch.
 */
function getCurrentPinDigest(): Promise<string | null> {
  const sessionDigest = getSessionPinDigest()
  if (sessionDigest) {
    return Promise.resolve(sessionDigest)
  }
  return getItem(PIN_KEY)
}

let pinChangeInFlight: Promise<PinChangeResult> | null = null

/**
 * Sets a new main PIN, re-encrypting every PIN-bound secret first.
 *
 * An established PIN is only replaced by someone who enters it, checked here
 * so no screen can skip it. It goes first, so the duress check below cannot be
 * probed without it.
 *
 * Unlock tests the duress PIN before the main PIN, so a main PIN equal to the
 * duress PIN would wipe the wallet on a normal unlock. The duress digest is
 * checked even while disabled, since re-enabling it keeps the stored digest.
 *
 * The unlock screen takes the main credential's mode and PIN length, so a
 * duress credential of the old mode or length could no longer be entered
 * after either changes; it is cleared instead.
 */
async function runChangePin(
  { authMode = 'pin', currentPin, newPin }: PinChangeRequest,
  reEncryptSecrets: (oldDigest: string, newDigest: string) => Promise<void>
): Promise<PinChangeResult> {
  const currentPinRequired = isCurrentPinRequired(useAuthStore.getState())
  if (!(await isCurrentPinAccepted(currentPin))) {
    return 'currentPinRejected'
  }
  const duressDigest = await getItem(DURESS_PIN_KEY)
  if (duressDigest && (await pinMatchesDuressDigest(newPin, duressDigest))) {
    return 'matchesDuress'
  }

  const currentDigest = await getCurrentPinDigest()
  if (currentPinRequired && !currentDigest) {
    return 'reEncryptFailed'
  }
  const currentLength = await getStoredPinLength()
  const currentAuthMode =
    (await getStoredAuthMode()) ?? useAuthStore.getState().authMode
  const material = await preparePinMaterial(newPin, authMode)
  if (currentDigest && currentDigest !== material.digest) {
    try {
      await reEncryptSecrets(currentDigest, material.digest)
    } catch {
      return 'reEncryptFailed'
    }
  }
  const committed = await commitOrRollBack(material)
  if (!committed) {
    return 'reEncryptFailed'
  }
  useAuthStore.getState().setAuthMode(authMode)

  const authModeChanged = authMode !== currentAuthMode
  // Legacy installs lack PIN_LENGTH_KEY, but the verified currentPin tells us
  // the old length so a length change still clears an un-enterable duress PIN.
  const effectiveCurrentLength =
    currentLength ?? (currentPinRequired ? currentPin.length : null)
  const pinLengthChanged =
    authMode === 'pin' &&
    effectiveCurrentLength !== null &&
    material.length !== effectiveCurrentLength
  if (!duressDigest || (!authModeChanged && !pinLengthChanged)) {
    return 'changed'
  }
  try {
    await useAuthStore.getState().clearDuressPin()
  } catch {
    return 'duressClearFailed'
  }
  return 'duressCleared'
}

async function changePin(
  request: PinChangeRequest,
  reEncryptSecrets: (oldDigest: string, newDigest: string) => Promise<void>
): Promise<PinChangeResult> {
  if (pinChangeInFlight) {
    return 'reEncryptFailed'
  }
  const task = runChangePin(request, reEncryptSecrets)
  pinChangeInFlight = task
  try {
    return await task
  } finally {
    if (pinChangeInFlight === task) {
      pinChangeInFlight = null
    }
  }
}

/**
 * changePin for a screen: a throw anywhere in the change leaves the stored
 * PIN as it was (the re-key journal undoes any secret that already moved), so
 * it reports a failed change instead of leaving the caller waiting.
 */
async function changePinOrFail(
  request: PinChangeRequest,
  reEncryptSecrets: (oldDigest: string, newDigest: string) => Promise<void>
): Promise<PinChangeResult> {
  try {
    return await changePin(request, reEncryptSecrets)
  } catch {
    return 'reEncryptFailed'
  }
}

export { changePin, changePinOrFail }
