import {
  CheckStateEnum,
  getDecodedToken,
  getEncodedTokenV3,
  getEncodedTokenV4,
  HttpResponseError,
  Mint,
  MintOperationError,
  splitAmount,
  Wallet
} from '@cashu/cashu-ts'
import type {
  Keyset,
  MeltQuoteBolt11Response,
  MintQuoteState,
  Proof,
  SerializedBlindedSignature,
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
import {
  HTTP_CLIENT_ERROR_RANGE_START,
  HTTP_SERVER_ERROR_RANGE_START
} from '@/constants/http'
import type {
  EcashChangeOutput,
  EcashKeysetCounter,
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
import { toChangeOutput, unblindChange } from '@/utils/ecashMeltChange'
import { meltSatsNeeded } from '@/utils/ecashMintRoute'
import { isSameMintUrl, normalizeMintUrl } from '@/utils/ecashMintUrl'
import { AppError } from '@/utils/errors'
import { isRecord } from '@/utils/object'
import { withTimeout } from '@/utils/time'

type KeysetResponse = {
  id: string
  unit?: string
  active?: boolean
}

const walletCache = new Map<string, Wallet>()

// One wallet per mint, however its URL is spelled: a second wallet would count
// its secrets on its own and reuse numbers the mint already signed.
function walletCacheKey(accountId: string, mintUrl: string): string {
  return `${accountId}:${normalizeMintUrl(mintUrl)}`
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

/** Change of a melt the mint paid after its own request had ended. */
async function unblindLateChange(
  wallet: Wallet,
  signatures: SerializedBlindedSignature[],
  changeOutputs: EcashChangeOutput[]
): Promise<Proof[]> {
  const [firstOutput] = changeOutputs
  if (!firstOutput || signatures.length === 0) {
    return []
  }
  const keyset = await wallet.keyChain.ensureKeysetKeys(firstOutput.id)
  try {
    return unblindChange(signatures, changeOutputs, keyset)
  } catch {
    // A wrongly signed change never gets right, and the payment is done.
    return []
  }
}

export async function checkMeltQuote(
  accountId: string,
  mintUrl: string,
  quoteId: string,
  changeOutputs: EcashChangeOutput[],
  options?: WalletOptions
): Promise<EcashMeltResult> {
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()
  const quote = await wallet.checkMeltQuoteBolt11(quoteId)
  const status = toEcashMeltStatus(quote.state)
  if (status !== 'paid') {
    return { status }
  }
  const change = await unblindLateChange(
    wallet,
    quote.change ?? [],
    changeOutputs
  )
  return { change: change.map((proof) => ({ ...proof, mintUrl })), status }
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
  return mapMeltQuote(quote, mintUrl, invoice)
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
  return mapMeltQuote(quote, mintUrl, invoice)
}

function mapMeltQuote(
  quote: MeltQuoteBolt11Response,
  mintUrl: string,
  invoice: string
): MeltQuote {
  return {
    amount: quote.amount,
    expiry: quote.expiry,
    fee_reserve: quote.fee_reserve,
    invoice,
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
 * Input fees a melt pays on top of the quote: one to swap the proofs for the
 * needed amount and one to melt the swapped proofs.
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
 * Whether the mint refused to pay. After any other error, such as an answer
 * that cannot be read, the Lightning payment can still settle.
 */
function isMeltRejected(error: unknown): boolean {
  if (error instanceof MintOperationError) {
    return error.code !== ECASH_QUOTE_PENDING_ERROR_CODE
  }
  return (
    error instanceof HttpResponseError &&
    error.status >= HTTP_CLIENT_ERROR_RANGE_START &&
    error.status < HTTP_SERVER_ERROR_RANGE_START
  )
}

/**
 * Swaps `proofs` at the mint for exact ones that pay the quote (`send`) and
 * the rest (`keep`). The inputs are spent afterwards.
 */
export async function swapProofsForMelt(
  accountId: string,
  quote: MeltQuote,
  proofs: EcashProof[],
  options?: WalletOptions
): Promise<{ keep: EcashProof[]; send: EcashProof[] }> {
  const { mintUrl } = quote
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

  const { keep, send } = await wallet.send(meltSatsNeeded(quote), validProofs, {
    includeFees: true
  })
  return {
    keep: [...keep.map((p) => ({ ...p, mintUrl })), ...pendingProofs],
    send: send.map((p) => ({ ...p, mintUrl }))
  }
}

/** Pays the quote with the exact proofs from `swapProofsForMelt`. */
export async function meltProofs(
  accountId: string,
  quote: MeltQuote,
  proofs: EcashProof[],
  onChangeOutputs: (changeOutputs: EcashChangeOutput[]) => void,
  options?: WalletOptions
): Promise<EcashMeltResult> {
  const { mintUrl } = quote
  const wallet = getWallet(accountId, mintUrl, options)
  await wallet.loadMint()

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
  const preview = await wallet.prepareMelt(BOLT11_METHOD, cashuQuote, proofs)
  onChangeOutputs(preview.outputData.map(toChangeOutput))
  const result = await wallet.completeMelt(preview).catch((error: unknown) => {
    if (isMeltRejected(error)) {
      throw error
    }
    return null
  })
  if (!result) {
    return { status: 'pending' }
  }

  const status = toEcashMeltStatus(result.quote.state)
  if (status !== 'paid') {
    return { status }
  }
  return { change: result.change.map((p) => ({ ...p, mintUrl })), status }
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
  if (!isSameMintUrl(decodedToken.mint, mintUrl)) {
    throw new Error('Token mint URL does not match current mint')
  }

  const proofs = await wallet.receive({ ...decodedToken, mint: mintUrl })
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
  /** Counter of the last secret the mint has signed, for each keyset. */
  lastCounters: EcashKeysetCounter[]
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
  const lastCounters = new Map<string, number>()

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
      if (result.lastCounterWithSignature !== undefined) {
        lastCounters.set(keyset.id, result.lastCounterWithSignature)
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
          if (contResult.lastCounterWithSignature !== undefined) {
            lastCounters.set(keyset.id, contResult.lastCounterWithSignature)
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
    return { complete, lastCounters: [], proofs: [] }
  }

  const proofStates = await wallet.checkProofsStates(allProofs)

  const unspentProofs: EcashProof[] = allProofs
    .filter((_, idx) => proofStates[idx]?.state === CheckStateEnum.UNSPENT)
    .map((p) => ({ ...p, mintUrl }))

  return {
    complete,
    lastCounters: Array.from(lastCounters, ([keysetId, counter]) => ({
      counter,
      keysetId
    })),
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
