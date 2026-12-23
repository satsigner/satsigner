import {
  CheckStateEnum,
  getDecodedToken,
  getEncodedTokenV3,
  getEncodedTokenV4,
  HttpResponseError,
  Mint,
  MintOperationError,
  NetworkError,
  splitAmount,
  Wallet
} from '@cashu/cashu-ts'
import type {
  Keyset,
  MeltQuoteBolt11Response,
  MintQuoteState,
  Proof,
  Token
} from '@cashu/cashu-ts'

import { MILLISATS_PER_SAT } from '@/constants/btc'
import {
  BOLT11_METHOD,
  ECASH_MAX_EMPTY_BATCHES,
  ECASH_QUOTE_PENDING_ERROR_CODE,
  ECASH_RESTORE_BATCH_SIZE,
  ECASH_RESTORE_TIMEOUT_MS,
  NUT15_MPP,
  SAT_UNIT
} from '@/constants/ecash'
import { HTTP_SERVER_ERROR_RANGE_START } from '@/constants/http'
import type {
  EcashMeltResult,
  EcashMint,
  EcashMintResult,
  EcashProof,
  EcashReceiveResult,
  EcashSendResult,
  EcashTokenValidation,
  MeltQuote,
  MintQuote,
  WalletOptions
} from '@/types/models/Ecash'
import { toEcashMeltStatus } from '@/utils/ecashMelt'
import { meltSatsNeeded } from '@/utils/ecashMintRoute'
import { toError } from '@/utils/error'
import { AppError } from '@/utils/errors'
import { isRecord } from '@/utils/object'
import { withTimeout } from '@/utils/time'

type KeysetResponse = {
  id: string
  unit?: string
  active?: boolean
}

const walletCache = new Map<string, Wallet>()

function walletCacheKey(accountId: string, mintUrl: string): string {
  return `${accountId}:${mintUrl}`
}

/** Keysets entry from a raw `/v1/keysets` body; malformed entries are skipped. */
function isKeysetResponse(value: unknown): value is KeysetResponse {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    (value.unit === undefined || typeof value.unit === 'string') &&
    (value.active === undefined || typeof value.active === 'boolean')
  )
}

/** Keysets already in the wallet keychain; empty until `loadMint` fills it. */
function getKeyChainKeysets(wallet: Wallet): Keyset[] {
  try {
    return wallet.keyChain.getKeysets()
  } catch {
    return []
  }
}

async function getKeysetsFromWallet(
  wallet: Wallet
): Promise<{ id: string; unit: string; active: boolean }[]> {
  // Method 1: Use mint.getKeySets() (the actual cashu-ts v3 API)
  try {
    const result = await wallet.mint.getKeySets()
    if (result.keysets && Array.isArray(result.keysets)) {
      return result.keysets
        .filter((ks) => isRecord(ks) && typeof ks.id === 'string')
        .map((ks) => ({
          active: ks.active !== false,
          id: ks.id,
          unit: ks.unit ?? 'sat'
        }))
    }
  } catch {
    // Fall through to next method
  }

  // Method 2: Read the keychain (in-memory after loadMint)
  const keyChainKeysets = getKeyChainKeysets(wallet)
  if (keyChainKeysets.length > 0) {
    return keyChainKeysets.map((ks) => ({
      active: ks.isActive !== false,
      id: ks.id,
      unit: ks.unit ?? 'sat'
    }))
  }

  // Method 3: Direct HTTP fallback
  const { mintUrl } = wallet.mint
  if (mintUrl) {
    try {
      const response = await fetch(`${mintUrl}/v1/keysets`)
      if (response.ok) {
        const data: unknown = await response.json()
        const keysets =
          isRecord(data) && Array.isArray(data.keysets) ? data.keysets : []
        return keysets.filter(isKeysetResponse).map((ks) => ({
          active: ks.active !== false,
          id: ks.id,
          unit: ks.unit ?? 'sat'
        }))
      }
    } catch {
      // Fall through
    }
  }

  return []
}

function createWallet(mintUrl: string, options?: WalletOptions): Wallet {
  const mint = new Mint(mintUrl)
  const walletOpts: Record<string, unknown> = { unit: 'sat' }

  if (options?.bip39seed) {
    walletOpts.bip39seed = options.bip39seed
    walletOpts.secretsPolicy = 'deterministic'
  }

  if (options?.counterInit) {
    walletOpts.counterInit = options.counterInit
  }

  const wallet = new Wallet(mint, walletOpts)

  if (options?.bip39seed && options.onCounterReserved) {
    wallet.on.countersReserved(options.onCounterReserved)
  }
  return wallet
}

function getWallet(
  accountId: string,
  mintUrl: string,
  options?: WalletOptions
): Wallet {
  const cacheKey = walletCacheKey(accountId, mintUrl)

  const cachedWallet = walletCache.get(cacheKey)
  if (cachedWallet) {
    return cachedWallet
  }
  const wallet = createWallet(mintUrl, options)
  walletCache.set(cacheKey, wallet)
  return wallet
}

export async function connectToMint(mintUrl: string): Promise<EcashMint> {
  const tempMint = new Mint(mintUrl)
  const tempWallet = new Wallet(tempMint)
  await tempWallet.loadMint()
  const mintInfo = tempWallet.getMintInfo()
  const keysets = await getKeysetsFromWallet(tempWallet)
  return {
    balance: 0,
    isConnected: true,
    keysets: keysets
      .filter((ks) => ks.unit === 'sat')
      .map((ks) => ({
        active: ks.active,
        id: ks.id,
        unit: 'sat' as const
      })),
    lastSync: new Date().toISOString(),
    name: mintInfo.name || `Mint ${mintUrl}`,
    url: mintUrl
  }
}

export async function createMintQuote(
  accountId: string,
  mintUrl: string,
  amount: number,
  options?: WalletOptions
): Promise<MintQuote> {
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()
  const quote = await wallet.createMintQuote(amount)
  return {
    expiry: quote.expiry,
    mintUrl,
    paid: false,
    quote: quote.quote,
    request: quote.request
  }
}

export async function checkMintQuote(
  accountId: string,
  mintUrl: string,
  quoteId: string,
  options?: WalletOptions
): Promise<MintQuoteState> {
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()
  const quoteStatus = await wallet.checkMintQuote(quoteId)
  return quoteStatus.state
}

export async function checkMeltQuoteState(
  accountId: string,
  mintUrl: string,
  quoteId: string,
  options?: WalletOptions
): Promise<EcashMeltResult['status']> {
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()
  const quoteStatus = await wallet.checkMeltQuoteBolt11(quoteId)
  return toEcashMeltStatus(quoteStatus.state)
}

export async function mintProofs(
  accountId: string,
  mintUrl: string,
  amount: number,
  quoteId: string,
  options?: WalletOptions
): Promise<EcashMintResult> {
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()
  const proofs = await wallet.mintProofs(amount, quoteId)
  return {
    proofs: proofs.map((p) => ({ ...p, mintUrl })),
    totalAmount: amount
  }
}

export async function createMeltQuote(
  accountId: string,
  mintUrl: string,
  invoice: string,
  options?: WalletOptions
): Promise<MeltQuote> {
  const wallet = getWallet(accountId, mintUrl, options)
  const quote = await wallet.createMeltQuote(invoice)
  return mapMeltQuote(quote, mintUrl)
}

export async function createMppMeltQuote(
  accountId: string,
  mintUrl: string,
  invoice: string,
  amountSats: number,
  options?: WalletOptions
): Promise<MeltQuote> {
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()
  const quote = await wallet.createMultiPathMeltQuote(
    invoice,
    amountSats * MILLISATS_PER_SAT
  )
  return mapMeltQuote(quote, mintUrl)
}

function mapMeltQuote(
  quote: MeltQuoteBolt11Response,
  mintUrl: string
): MeltQuote {
  return {
    amount: quote.amount,
    expiry: quote.expiry,
    fee_reserve: quote.fee_reserve,
    mintUrl,
    paid: false,
    quote: quote.quote
  }
}

export async function mintSupportsBolt11Mpp(
  accountId: string,
  mintUrl: string,
  options?: WalletOptions
): Promise<boolean> {
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()
  const nut15 = wallet.getMintInfo().isSupported(NUT15_MPP)
  if (!nut15.supported || !nut15.params) {
    return false
  }
  return nut15.params.some(
    (method) => method.method === BOLT11_METHOD && method.unit === SAT_UNIT
  )
}

/** Fee to spend the proofs that are worth `amount` after paying that same fee. */
function getSendProofsFee(wallet: Wallet, amount: number, fee = 0): number {
  const { id, keys } = wallet.getKeyset()
  const proofCount =
    splitAmount(amount, keys).length + splitAmount(fee, keys).length
  return wallet.getFeesForKeyset(proofCount, id) > fee
    ? getSendProofsFee(wallet, amount, fee + 1)
    : fee
}

/**
 * Input fees `meltProofs` pays on top of the quote: one to swap the proofs for
 * the needed amount and one to melt the swapped proofs.
 */
export async function getMeltInputFee(
  accountId: string,
  quote: MeltQuote,
  proofs: EcashProof[],
  options?: WalletOptions
): Promise<number> {
  const wallet = getWallet(accountId, quote.mintUrl, options)
  await wallet.loadMint()

  const satsNeeded = meltSatsNeeded(quote)
  const meltFee = getSendProofsFee(wallet, satsNeeded)
  const { send } = wallet.selectProofsToSend(proofs, satsNeeded + meltFee, true)
  const swapFee = wallet.getFeesForProofs(send.length > 0 ? send : proofs)
  return meltFee + swapFee
}

export class EcashSpentProofsError extends AppError {
  readonly spentProofSecrets: string[]

  constructor(spentProofSecrets: string[]) {
    super(
      `Token already spent. ${spentProofSecrets.length} proof(s) have been spent.`
    )
    this.name = 'EcashSpentProofsError'
    this.spentProofSecrets = spentProofSecrets
  }
}

/**
 * The melt failed after the mint swapped the input proofs, so the inputs are
 * spent and `keep` and `send` hold the value. `send` can still be pending at
 * the mint when the payment is in flight.
 */
export class EcashMeltFailedError extends AppError {
  readonly keep: EcashProof[]
  readonly send: EcashProof[]

  constructor(keep: EcashProof[], send: EcashProof[], cause: unknown) {
    super(toError(cause).message, { cause })
    this.name = 'EcashMeltFailedError'
    this.keep = keep
    this.send = send
  }
}

/** Without a final answer from the mint, the Lightning payment can still settle. */
function isMeltInFlight(error: unknown): boolean {
  if (error instanceof MintOperationError) {
    return error.code === ECASH_QUOTE_PENDING_ERROR_CODE
  }
  if (error instanceof HttpResponseError) {
    return error.status >= HTTP_SERVER_ERROR_RANGE_START
  }
  return error instanceof NetworkError
}

export async function meltProofs(
  accountId: string,
  mintUrl: string,
  quote: MeltQuote,
  proofs: EcashProof[],
  options?: WalletOptions
): Promise<EcashMeltResult> {
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()

  const { pendingProofs, spentProofs, validProofs } = await validateProofs(
    accountId,
    mintUrl,
    proofs,
    options
  )
  if (spentProofs.length > 0) {
    throw new EcashSpentProofsError(spentProofs.map((proof) => proof.secret))
  }
  if (validProofs.length === 0) {
    throw new Error('No valid proofs available to melt')
  }

  const cashuQuote: MeltQuoteBolt11Response = {
    amount: quote.amount,
    expiry: quote.expiry,
    fee_reserve: quote.fee_reserve,
    payment_preimage: null,
    quote: quote.quote,
    request: '',
    state: 'UNPAID',
    unit: 'sat'
  }

  const { keep, send } = await wallet.send(meltSatsNeeded(quote), validProofs, {
    includeFees: true
  })
  const keepProofs = [...keep.map((p) => ({ ...p, mintUrl })), ...pendingProofs]
  const sendProofs = send.map((p) => ({ ...p, mintUrl }))
  const result = await wallet
    .meltProofs(cashuQuote, send)
    .catch((error: unknown) => {
      if (isMeltInFlight(error)) {
        return null
      }
      throw new EcashMeltFailedError(keepProofs, sendProofs, error)
    })
  if (!result) {
    return { keep: keepProofs, send: sendProofs, status: 'pending' }
  }

  const status = toEcashMeltStatus(result.quote.state)
  if (status !== 'paid') {
    return { keep: keepProofs, send: sendProofs, status }
  }
  return {
    change: result.change.map((p) => ({ ...p, mintUrl })),
    keep: keepProofs,
    preimage: result.quote.payment_preimage ?? undefined,
    status
  }
}

async function validateProofs(
  accountId: string,
  mintUrl: string,
  proofs: EcashProof[],
  options?: WalletOptions
): Promise<{
  pendingProofs: EcashProof[]
  spentProofs: EcashProof[]
  validProofs: EcashProof[]
}> {
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()

  const proofStates = await wallet.checkProofsStates(proofs)

  const pendingProofs: EcashProof[] = []
  const spentProofs: EcashProof[] = []
  const validProofs: EcashProof[] = []

  for (const [index, state] of proofStates.entries()) {
    if (state.state === CheckStateEnum.UNSPENT) {
      validProofs.push(proofs[index])
    } else if (state.state === CheckStateEnum.PENDING) {
      pendingProofs.push(proofs[index])
    } else if (state.state === CheckStateEnum.SPENT) {
      spentProofs.push(proofs[index])
    }
  }

  return { pendingProofs, spentProofs, validProofs }
}

export async function sendEcash(
  accountId: string,
  mintUrl: string,
  amount: number,
  proofs: EcashProof[],
  memo?: string,
  options?: WalletOptions
): Promise<EcashSendResult> {
  if (!proofs || proofs.length === 0) {
    throw new Error('No proofs available to send')
  }

  const { pendingProofs, spentProofs, validProofs } = await validateProofs(
    accountId,
    mintUrl,
    proofs,
    options
  )

  if (spentProofs.length > 0) {
    throw new EcashSpentProofsError(spentProofs.map((proof) => proof.secret))
  }

  if (validProofs.length === 0) {
    throw new Error('No valid proofs available to send')
  }

  const totalProofAmount = validProofs.reduce(
    (sum, proof) => sum + proof.amount,
    0
  )

  if (totalProofAmount < amount) {
    throw new Error(
      `Insufficient balance. Available: ${totalProofAmount} sats, Required: ${amount} sats`
    )
  }

  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()

  const { keep, send } = await wallet.send(amount, validProofs, {
    includeFees: true
  })

  const tokenPayload = { memo, mint: mintUrl, proofs: send, unit: 'sat' }
  const token = getEncodedTokenV4(tokenPayload)
  const tokenV3 = getEncodedTokenV3(tokenPayload)

  return {
    keep: [...keep.map((p) => ({ ...p, mintUrl })), ...pendingProofs],
    send: send.map((p) => ({ ...p, mintUrl })),
    token,
    tokenV3
  }
}

export function encodeProofsAsToken(
  mintUrl: string,
  proofs: EcashProof[],
  memo?: string,
  tokenVersion: 'v3' | 'v4' = 'v4'
): string {
  const tokenPayload = { memo, mint: mintUrl, proofs, unit: 'sat' }
  return tokenVersion === 'v3'
    ? getEncodedTokenV3(tokenPayload)
    : getEncodedTokenV4(tokenPayload)
}

/**
 * Tokens carry short keyset ids, and v2 ones only map back to full ids
 * against the mint's keysets, so the mint is loaded before decoding.
 */
async function decodeTokenAtMint(
  wallet: Wallet,
  token: string
): Promise<Token> {
  await wallet.loadMint()
  return getDecodedToken(token, wallet.keyChain.getAllKeysetIds())
}

export async function receiveEcash(
  accountId: string,
  mintUrl: string,
  token: string,
  options?: WalletOptions
): Promise<EcashReceiveResult> {
  const wallet = getWallet(accountId, mintUrl, options)
  const decodedToken = await decodeTokenAtMint(wallet, token)
  if (decodedToken.mint !== mintUrl) {
    throw new Error('Token mint URL does not match current mint')
  }

  const proofs = await wallet.receive(decodedToken)
  const totalAmount = proofs.reduce((sum, proof) => sum + proof.amount, 0)

  return {
    memo: decodedToken.memo,
    proofs: proofs.map((p) => ({ ...p, mintUrl })),
    totalAmount
  }
}

/**
 * Secrets of the proofs inside `token`, or none when it does not decode.
 * Short keyset ids in a v4 token only decode against the mint's full ids.
 */
export function getTokenProofSecrets(
  token: string,
  keysetIds: string[]
): string[] {
  try {
    return getDecodedToken(token, keysetIds).proofs.map((proof) => proof.secret)
  } catch {
    return []
  }
}

export function getMintBalance(mintUrl: string, proofs: EcashProof[]): number {
  return proofs
    .filter((p) => p.mintUrl === mintUrl)
    .reduce((sum, proof) => sum + proof.amount, 0)
}

export function getLargestMintBalance(
  mintUrls: string[],
  proofs: EcashProof[]
): number {
  if (mintUrls.length === 0) {
    return 0
  }
  return Math.max(...mintUrls.map((url) => getMintBalance(url, proofs)))
}

export async function validateEcashToken(
  token: string,
  accountId: string,
  mintUrl: string,
  options?: WalletOptions
): Promise<EcashTokenValidation> {
  try {
    const wallet = getWallet(accountId, mintUrl, options)
    const decodedToken = await decodeTokenAtMint(wallet, token)

    const proofs = decodedToken.proofs || []
    if (proofs.length === 0) {
      return { details: 'No proofs found in token', isValid: false }
    }

    const proofStates = await wallet.checkProofsStates(proofs)

    const spentProofs = proofStates.filter(
      (state) => state.state === CheckStateEnum.SPENT
    )
    const unspentProofs = proofStates.filter(
      (state) => state.state === CheckStateEnum.UNSPENT
    )
    const pendingProofs = proofStates.filter(
      (state) => state.state === CheckStateEnum.PENDING
    )

    if (spentProofs.length === proofs.length) {
      return {
        details: 'All proofs have been spent',
        isSpent: true,
        isValid: true
      }
    } else if (unspentProofs.length === proofs.length) {
      return {
        details: 'All proofs are unspent',
        isSpent: false,
        isValid: true
      }
    } else if (pendingProofs.length > 0) {
      return {
        details: `${pendingProofs.length} proof(s) are pending`,
        isSpent: false,
        isValid: true
      }
    }
    return {
      details: `Mixed state: ${spentProofs.length} spent, ${unspentProofs.length} unspent`,
      isSpent: false,
      isValid: true
    }
  } catch {
    return {
      details: 'Failed to check proof states.',
      isValid: false
    }
  }
}

type SeedRestoreResult = {
  proofs: EcashProof[]
  lastCounter?: number
  /** False when a keyset could not be scanned, so proofs may be missing. */
  complete: boolean
}

/**
 * The restore scan uses a wallet without the counter listener, so it must
 * never stay cached: the next send or mint would advance counters without
 * saving them and reuse deterministic outputs after a restart.
 */
export async function restoreProofsFromSeed(
  accountId: string,
  mintUrl: string,
  seed: Uint8Array,
  counterInit?: Record<string, number>
): Promise<SeedRestoreResult> {
  try {
    return await scanProofsFromSeed(mintUrl, seed, counterInit)
  } finally {
    // The restore advances the stored counters; the next wallet starts there.
    clearWalletCache(accountId, mintUrl)
  }
}

async function scanProofsFromSeed(
  mintUrl: string,
  seed: Uint8Array,
  counterInit?: Record<string, number>
): Promise<SeedRestoreResult> {
  // A wallet of its own: the cached one may be minting meanwhile, and its
  // counters must keep reaching the store.
  const wallet = createWallet(mintUrl, { bip39seed: seed, counterInit })

  await wallet.loadMint()

  const mintKeysets = await getKeysetsFromWallet(wallet)

  const satKeysets = mintKeysets.filter((ks) => ks.unit === 'sat')
  const sortedKeysets = [
    ...satKeysets.filter((ks) => ks.active),
    ...satKeysets.filter((ks) => !ks.active)
  ]

  const allProofs: Proof[] = []
  const unscannedKeysetIds: string[] = []
  let lastCounter: number | undefined

  for (const keyset of sortedKeysets) {
    try {
      const result = await withTimeout(
        wallet.restore(0, ECASH_RESTORE_BATCH_SIZE, { keysetId: keyset.id }),
        ECASH_RESTORE_TIMEOUT_MS
      )

      if (result.proofs.length === 0) {
        continue
      }

      allProofs.push(...result.proofs)
      if (
        result.lastCounterWithSignature !== undefined &&
        (lastCounter === undefined ||
          result.lastCounterWithSignature > lastCounter)
      ) {
        lastCounter = result.lastCounterWithSignature
      }

      let nextCounter = ECASH_RESTORE_BATCH_SIZE
      let emptyBatches = 0
      while (emptyBatches < ECASH_MAX_EMPTY_BATCHES) {
        const contResult = await withTimeout(
          wallet.restore(nextCounter, ECASH_RESTORE_BATCH_SIZE, {
            keysetId: keyset.id
          }),
          ECASH_RESTORE_TIMEOUT_MS
        )
        if (contResult.proofs.length > 0) {
          allProofs.push(...contResult.proofs)
          emptyBatches = 0
          if (
            contResult.lastCounterWithSignature !== undefined &&
            (lastCounter === undefined ||
              contResult.lastCounterWithSignature > lastCounter)
          ) {
            lastCounter = contResult.lastCounterWithSignature
          }
        } else {
          emptyBatches += 1
        }
        nextCounter += ECASH_RESTORE_BATCH_SIZE
      }
    } catch {
      unscannedKeysetIds.push(keyset.id)
    }
  }

  const complete = unscannedKeysetIds.length === 0
  if (allProofs.length === 0) {
    return { complete, proofs: [] }
  }

  const proofStates = await wallet.checkProofsStates(allProofs)

  const unspentProofs: EcashProof[] = allProofs
    .filter((_, idx) => proofStates[idx]?.state === CheckStateEnum.UNSPENT)
    .map((p) => ({ ...p, mintUrl }))

  return {
    complete,
    lastCounter,
    proofs: unspentProofs
  }
}

export function clearWalletCache(accountId?: string, mintUrl?: string): void {
  if (accountId && mintUrl) {
    walletCache.delete(walletCacheKey(accountId, mintUrl))
  } else if (accountId) {
    const prefix = `${accountId}:`
    for (const key of walletCache.keys()) {
      if (!key.startsWith(prefix)) {
        continue
      }
      walletCache.delete(key)
    }
  } else {
    walletCache.clear()
  }
}
