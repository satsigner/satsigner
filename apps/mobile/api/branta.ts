import {
  BrantaEnvironment,
  BrantaPaymentException,
  BrantaPaymentExceptionReason,
  BrantaService,
  createNobleCryptoProvider
} from '@branta-ops/branta'
import type { VerifyResult } from '@branta-ops/branta'
import { gcm } from '@noble/ciphers/aes.js'
import { hmac } from '@noble/hashes/hmac'
import { sha256 } from '@noble/hashes/sha2'
import { randomBytes } from '@noble/hashes/utils'
import Constants from 'expo-constants'

import { BRANTA_LOOKUP_TIMEOUT_MS } from '@/constants/branta'
import { useSettingsStore } from '@/store/settings'
import type { BrantaLookupResult } from '@/types/models/Branta'
import { NO_BRANTA_RESULT, payableDestinations } from '@/utils/brantaBinding'
import { toBrantaPayee } from '@/utils/brantaPayee'

type BrantaLookupClient = Pick<BrantaService, 'verify'>

let service: BrantaService | undefined
let lookupPermits = 0

function allowBrantaLookup() {
  lookupPermits += 1
}

function resetBrantaLookupPermits() {
  lookupPermits = 0
}

function takeBrantaLookupPermit() {
  if (lookupPermits === 0) {
    return false
  }
  lookupPermits -= 1
  return true
}

function isProductionBranta(extra: unknown): boolean {
  if (!extra || typeof extra !== 'object') {
    return false
  }
  if (!('brantaEnvironment' in extra)) {
    return false
  }
  return extra.brantaEnvironment === 'production'
}

function brantaEnvironment() {
  if (isProductionBranta(Constants.expoConfig?.extra)) {
    return BrantaEnvironment.Production
  }
  return BrantaEnvironment.Staging
}

/**
 * Wallets read Branta. React Native has no `crypto.subtle`, so lookups go
 * through the noble provider. Production builds use the production API;
 * every other build uses staging.
 */
function getBrantaService(): BrantaService {
  if (!service) {
    service = new BrantaService({
      crypto: createNobleCryptoProvider({ gcm, hmac, randomBytes, sha256 }),
      environment: brantaEnvironment()
    })
  }
  return service
}

function resultFromVerify(result: VerifyResult): BrantaLookupResult {
  if (result.status === 'tampered' || result.status === 'incomplete') {
    return { match: null, notice: result.status }
  }
  if (result.status !== 'match') {
    return NO_BRANTA_RESULT
  }
  const payee = toBrantaPayee(result)
  if (!payee) {
    return NO_BRANTA_RESULT
  }
  const destinations = payableDestinations(result.matchedDestinations)
  return { match: { destinations, payee }, notice: null }
}

function noticeFromLookupError(error: unknown): BrantaLookupResult['notice'] {
  if (
    error instanceof BrantaPaymentException &&
    error.reason === BrantaPaymentExceptionReason.CryptoUnavailable
  ) {
    return 'unavailable'
  }
  return 'incomplete'
}

/**
 * Looks up a scanned or pasted destination. Pass the full QR or pasted text.
 * `verify` reads `branta_id` / `branta_secret` and derived-key payments.
 * Unknown is not shown. Tampered, incomplete, and missing crypto are.
 */
async function lookupBrantaPayee(
  input: string,
  client?: BrantaLookupClient
): Promise<BrantaLookupResult> {
  const permitted = takeBrantaLookupPermit()
  if (!permitted || useSettingsStore.getState().brantaLookupMode === 'off') {
    return NO_BRANTA_RESULT
  }

  const trimmed = input.trim()
  if (!trimmed) {
    return NO_BRANTA_RESULT
  }

  const lookupClient = client ?? getBrantaService()

  const controller = new AbortController()
  const timer = setTimeout(() => {
    controller.abort()
  }, BRANTA_LOOKUP_TIMEOUT_MS)

  try {
    const result = await lookupClient.verify(
      trimmed,
      undefined,
      controller.signal
    )
    return resultFromVerify(result)
  } catch (error) {
    return { match: null, notice: noticeFromLookupError(error) }
  } finally {
    clearTimeout(timer)
  }
}

export { allowBrantaLookup, lookupBrantaPayee, resetBrantaLookupPermits }
