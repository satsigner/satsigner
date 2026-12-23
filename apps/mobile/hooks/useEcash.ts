import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import {
  clearWalletCache,
  connectToMint,
  createMeltQuote,
  createMintQuote,
  EcashSpentProofsError,
  getMintBalance,
  meltProofs,
  receiveEcash,
  sendEcash,
  validateEcashToken
} from '@/api/ecash'
import { useEcashAccountState } from '@/hooks/useEcashAccountState'
import { t } from '@/locales'
import { getEcashAccountStore } from '@/services/ecash/accountStore'
import {
  EcashPaymentError,
  payLightningInvoiceFromMints
} from '@/services/ecash/lightningPayment'
import { proofsAfterFailedMelt } from '@/services/ecash/meltFailure'
import { restoreProofsFromMints } from '@/services/ecash/restore'
import {
  getEcashSeed,
  getEcashWalletOptions
} from '@/services/ecash/walletOptions'
import { useEcashStore } from '@/store/ecash'
import type {
  EcashMeltResult,
  EcashMint,
  EcashProof,
  EcashReceiveResult,
  EcashSendResult,
  EcashTokenValidation,
  EcashTransaction,
  MeltQuote,
  MintQuote,
  WalletOptions
} from '@/types/models/Ecash'
import { randomKey } from '@/utils/crypto'
import {
  collectMintUrlsForRestore,
  EcashBackupValidationError,
  parseEcashBackupJson
} from '@/utils/ecashBackup'
import { proofsAfterMeltResult } from '@/utils/ecashMelt'
import { getMintConnectionErrorReason } from '@/utils/ecashMintError'
import { isSameMintUrl, normalizeMintUrl } from '@/utils/ecashMintUrl'
import { toPaymentErrorMessage } from '@/utils/ecashPaymentError'
import { proofsAfterSend, removeSpentSecrets } from '@/utils/ecashProofs'
import { toError } from '@/utils/error'

const TOKEN_NOT_CHECKED: EcashTokenValidation = {
  details: 'Token could not be checked',
  isValid: false
}

export function useEcash() {
  const {
    activeAccount,
    activeAccountId,
    mintQuotes,
    mints,
    proofs,
    transactions
  } = useEcashAccountState()
  const [
    renameAccount,
    removeAccount,
    addMintAction,
    removeMintAction,
    addProofsAction,
    setProofsAction,
    updateMintBalance,
    addMintQuoteAction,
    addMeltQuoteAction,
    removeMeltQuoteAction,
    addTransactionAction,
    updateTransactionAction,
    restoreFromBackup,
    clearAccountData
  ] = useEcashStore(
    useShallow((state) => [
      state.renameAccount,
      state.removeAccount,
      state.addMint,
      state.removeMint,
      state.addProofs,
      state.setProofs,
      state.updateMintBalance,
      state.addMintQuote,
      state.addMeltQuote,
      state.removeMeltQuote,
      state.addTransaction,
      state.updateTransaction,
      state.restoreFromBackup,
      state.clearAccountData
    ])
  )

  function getWalletOptions(): Promise<WalletOptions> {
    if (!activeAccountId) {
      return Promise.resolve({})
    }
    return getEcashWalletOptions(activeAccountId)
  }

  async function restoreConnectedMintProofs(
    accountId: string,
    mintUrl: string
  ) {
    const seed = await getEcashSeed(accountId)
    if (!seed) {
      toast.warning(t('ecash.recovery.seedNotFound'))
      return
    }
    toast.info(t('ecash.recovery.restoring'))
    const { mintsFailed, proofsFound } = await restoreProofsFromMints(
      accountId,
      [mintUrl],
      seed,
      getEcashAccountStore(accountId)
    )
    if (proofsFound > 0) {
      toast.success(t('ecash.success.proofsRestored', { count: proofsFound }))
      return
    }
    if (mintsFailed > 0) {
      toast.error(
        t('ecash.recovery.restoreFailed', {
          error: t('ecash.error.networkError')
        })
      )
      return
    }
    toast.info(t('ecash.info.noProofsFound'))
  }

  async function connectToMintHandler(
    enteredMintUrl: string
  ): Promise<EcashMint> {
    if (!activeAccountId) {
      throw new Error('No active account')
    }

    const existingMint = mints.find((mint) =>
      isSameMintUrl(mint.url, enteredMintUrl)
    )
    if (existingMint) {
      toast.info(t('ecash.info.mintAlreadyConnected'))
      return existingMint
    }

    // Proofs outlive the removal of their mint and are found by its exact URL.
    const mintUrl =
      proofs.find((proof) => isSameMintUrl(proof.mintUrl, enteredMintUrl))
        ?.mintUrl ?? normalizeMintUrl(enteredMintUrl)

    // Callers rely on the rethrow to keep what the user typed.
    const mint = await connectToMint(mintUrl).catch((error: unknown) => {
      toast.error(
        t('ecash.error.mintConnectionFailed', {
          error: getMintConnectionErrorReason(error)
        })
      )
      throw error
    })
    addMintAction(activeAccountId, mint)
    toast.success(t('ecash.success.mintConnected'))

    if (activeAccount?.hasSeed) {
      try {
        await restoreConnectedMintProofs(activeAccountId, mintUrl)
      } catch (error) {
        const message =
          error instanceof Error ? error.message : t('ecash.error.networkError')
        toast.error(t('ecash.recovery.restoreFailed', { error: message }))
      }
    }

    return mint
  }

  function disconnectMint(mintUrl: string) {
    if (!activeAccountId) {
      return
    }
    removeMintAction(activeAccountId, mintUrl)
    clearWalletCache(activeAccountId, mintUrl)
  }

  async function createMintQuoteHandler(
    mintUrl: string,
    amount: number,
    memo?: string
  ): Promise<MintQuote> {
    if (!activeAccountId) {
      throw new Error('No active account')
    }
    const options = await getWalletOptions()
    // The rethrow keeps the caller from showing an invoice.
    const quote = await createMintQuote(
      activeAccountId,
      mintUrl,
      amount,
      options
    ).catch((error: unknown) => {
      toast.error(
        t('ecash.error.invoiceCreationFailed', {
          error: toError(error).message
        })
      )
      throw error
    })
    addMintQuoteAction(activeAccountId, quote)

    const transaction: EcashTransaction = {
      amount,
      expiry: quote.expiry,
      id: quote.quote,
      label: memo,
      memo,
      mintUrl,
      quoteId: quote.quote,
      status: 'pending',
      timestamp: new Date().toISOString(),
      type: 'mint'
    }
    addTransactionAction(activeAccountId, transaction)

    return quote
  }

  async function createMeltQuoteHandler(
    mintUrl: string,
    invoice: string
  ): Promise<MeltQuote> {
    if (!activeAccountId) {
      throw new Error('No active account')
    }
    const options = await getWalletOptions()
    const quote = await createMeltQuote(
      activeAccountId,
      mintUrl,
      invoice,
      options
    )
    addMeltQuoteAction(activeAccountId, quote)
    return quote
  }

  function markReceivedTokensAsSpent() {
    if (!activeAccountId) {
      return
    }
    for (const transaction of transactions) {
      if (
        transaction.type === 'receive' &&
        transaction.tokenStatus === 'unspent'
      ) {
        updateTransactionAction(activeAccountId, transaction.id, {
          tokenStatus: 'spent'
        })
      }
    }
  }

  async function meltAndStoreProofs(
    accountId: string,
    mintUrl: string,
    quote: MeltQuote,
    proofsToMelt: EcashProof[],
    options: WalletOptions,
    meltOptions?: { silent?: boolean }
  ): Promise<EcashMeltResult> {
    const result = await meltProofs(
      accountId,
      mintUrl,
      quote,
      proofsToMelt,
      options
    )
    const transactionId = `melt_${Date.now()}_${await randomKey(9)}`
    const currentProofs = useEcashStore.getState().proofs[accountId] ?? []
    const remaining = proofsAfterMeltResult(currentProofs, proofsToMelt, result)
    setProofsAction(accountId, remaining)
    removeMeltQuoteAction(accountId, quote.quote)

    updateMintBalance(accountId, mintUrl, getMintBalance(mintUrl, remaining))

    if (result.status === 'unpaid') {
      throw new EcashPaymentError({ reason: 'meltUnpaid' })
    }

    if (result.status === 'paid') {
      markReceivedTokensAsSpent()
    }

    addTransactionAction(accountId, {
      amount: quote.amount,
      expiry: quote.expiry,
      id: transactionId,
      invoice: quote.quote,
      mintUrl,
      quoteId: quote.quote,
      reservedProofs: result.status === 'pending' ? result.send : undefined,
      status: result.status === 'paid' ? 'settled' : 'pending',
      timestamp: new Date().toISOString(),
      type: 'melt'
    })

    if (result.status === 'pending') {
      throw new EcashPaymentError({ reason: 'meltPending' })
    }

    if (!meltOptions?.silent) {
      toast.success(t('ecash.success.tokensMelted'))
    }
    return result
  }

  async function meltProofsHandler(
    mintUrl: string,
    quote: MeltQuote,
    proofsToMelt: EcashProof[],
    meltOptions?: { silent?: boolean }
  ): Promise<EcashMeltResult> {
    if (!activeAccountId) {
      throw new Error('No active account')
    }
    const options = await getWalletOptions()
    try {
      return await meltAndStoreProofs(
        activeAccountId,
        mintUrl,
        quote,
        proofsToMelt,
        options,
        meltOptions
      )
    } catch (error) {
      const remaining = proofsAfterFailedMelt(
        error,
        useEcashStore.getState().proofs[activeAccountId] ?? [],
        proofsToMelt
      )
      if (remaining) {
        setProofsAction(activeAccountId, remaining)
        updateMintBalance(
          activeAccountId,
          mintUrl,
          getMintBalance(mintUrl, remaining)
        )
      }
      throw error
    }
  }

  async function sendAndStoreProofs(
    accountId: string,
    mintUrl: string,
    amount: number,
    mintProofsList: EcashProof[],
    memo: string | undefined,
    options: WalletOptions
  ): Promise<EcashSendResult> {
    const result = await sendEcash(
      accountId,
      mintUrl,
      amount,
      mintProofsList,
      memo,
      options
    )
    const currentProofs = useEcashStore.getState().proofs[accountId] ?? []
    const remaining = proofsAfterSend(
      currentProofs,
      mintProofsList,
      result.keep
    )
    setProofsAction(accountId, remaining)
    updateMintBalance(accountId, mintUrl, getMintBalance(mintUrl, remaining))

    markReceivedTokensAsSpent()

    addTransactionAction(accountId, {
      amount,
      id: `send_${Date.now()}_${await randomKey(9)}`,
      memo,
      mintUrl,
      timestamp: new Date().toISOString(),
      token: result.token,
      type: 'send'
    })

    toast.success(t('ecash.success.tokenGenerated'))
    return result
  }

  async function sendEcashHandler(
    mintUrl: string,
    amount: number,
    memo?: string
  ): Promise<EcashSendResult> {
    if (!activeAccountId) {
      throw new Error('No active account')
    }
    const options = await getWalletOptions()

    const mintProofsList = (
      useEcashStore.getState().proofs[activeAccountId] ?? []
    ).filter((p) => p.mintUrl === mintUrl)

    try {
      return await sendAndStoreProofs(
        activeAccountId,
        mintUrl,
        amount,
        mintProofsList,
        memo,
        options
      )
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : t('ecash.error.networkError')

      if (error instanceof EcashSpentProofsError) {
        const remaining = removeSpentSecrets(
          useEcashStore.getState().proofs[activeAccountId] ?? [],
          error.spentProofSecrets
        )
        setProofsAction(activeAccountId, remaining)
        updateMintBalance(
          activeAccountId,
          mintUrl,
          getMintBalance(mintUrl, remaining)
        )
      }

      toast.error(errorMessage)
      throw error
    }
  }

  async function payLightningInvoice(
    invoice: string,
    amountSats: number,
    selectedMintUrl: string | null
  ) {
    if (!activeAccountId) {
      throw new Error('No active account')
    }
    const accountId = activeAccountId
    try {
      await payLightningInvoiceFromMints({
        accountId,
        addMeltQuote: (quote) => addMeltQuoteAction(accountId, quote),
        amountSats,
        createAndRecordMeltQuote: createMeltQuoteHandler,
        getProofs: () => useEcashStore.getState().proofs[accountId] ?? [],
        invoice,
        meltProofsAndUpdateStore: (mintUrl, quote, mintProofsList) =>
          meltProofsHandler(mintUrl, quote, mintProofsList, { silent: true }),
        mints,
        options: await getWalletOptions(),
        removeMeltQuote: (quoteId) => removeMeltQuoteAction(accountId, quoteId),
        selectedMintUrl
      })
    } catch (error) {
      if (!(error instanceof EcashPaymentError)) {
        throw error
      }
      throw new Error(toPaymentErrorMessage(error.failure), { cause: error })
    }
  }

  async function receiveEcashHandler(
    mintUrl: string,
    token: string
  ): Promise<EcashReceiveResult> {
    if (!activeAccountId) {
      throw new Error('No active account')
    }
    const options = await getWalletOptions()

    try {
      const result = await receiveEcash(
        activeAccountId,
        mintUrl,
        token,
        options
      )
      addProofsAction(activeAccountId, result.proofs)
      updateMintBalance(
        activeAccountId,
        mintUrl,
        getMintBalance(mintUrl, [...proofs, ...result.proofs])
      )

      addTransactionAction(activeAccountId, {
        amount: result.totalAmount,
        id: `receive_${Date.now()}_${await randomKey(9)}`,
        label: result.memo,
        memo: result.memo,
        mintUrl,
        status: 'completed',
        timestamp: new Date().toISOString(),
        tokenStatus: 'unspent',
        type: 'receive'
      })

      toast.success(t('ecash.success.tokenRedeemed'))
      return result
    } catch (error) {
      const rawMessage =
        error instanceof Error ? error.message : t('ecash.error.networkError')
      // Mints report already-claimed tokens through varied error strings
      // ("Token already spent", "outputs already signed before", "already used",
      // etc.). Surface a single localized message so the user knows the token
      // is unrecoverable instead of seeing cryptic mint internals.
      const lower = rawMessage.toLowerCase()
      const isAlreadyClaimed =
        lower.includes('already spent') ||
        lower.includes('already signed') ||
        lower.includes('already used') ||
        lower.includes('already_spent') ||
        lower.includes('token spent')
      const errorMessage = isAlreadyClaimed
        ? t('ecash.error.tokenAlreadyClaimed')
        : rawMessage

      addTransactionAction(activeAccountId, {
        amount: 0,
        id: `receive_failed_${Date.now()}_${await randomKey(9)}`,
        label: `Failed: ${errorMessage}`,
        memo: errorMessage,
        mintUrl,
        status: 'failed',
        timestamp: new Date().toISOString(),
        type: 'receive'
      })

      toast.error(errorMessage)
      throw error
    }
  }

  async function restoreFromSeedMintsHandler(mintUrls: string[]) {
    if (!activeAccountId || !activeAccount?.hasSeed) {
      throw new Error('Account has no seed for recovery')
    }

    const seed = await getEcashSeed(activeAccountId)
    if (!seed) {
      throw new Error('Could not retrieve seed')
    }

    const accountId = activeAccountId
    const summary = await restoreProofsFromMints(
      accountId,
      mintUrls,
      seed,
      getEcashAccountStore(accountId)
    )
    const { mintsFailed, mintsScanned, proofsFound } = summary

    if (proofsFound > 0) {
      toast.success(t('ecash.success.proofsRestored', { count: proofsFound }))
    } else if (mintsFailed === mintsScanned && mintsScanned > 0) {
      toast.error(t('ecash.recovery.restoreAllFailed'))
    } else {
      toast.info(t('ecash.info.noProofsFound'))
    }

    return summary
  }

  function restoreFromSeedHandler(mintUrl: string) {
    return restoreFromSeedMintsHandler([mintUrl])
  }

  function restoreAllAccountMintsFromSeed(extraUrl?: string) {
    return restoreFromSeedMintsHandler(
      collectMintUrlsForRestore(mints, proofs, extraUrl)
    )
  }

  async function validateToken(
    token: string,
    mintUrl: string
  ): Promise<EcashTokenValidation> {
    if (!activeAccountId) {
      return TOKEN_NOT_CHECKED
    }
    try {
      const options = await getWalletOptions()
      return await validateEcashToken(token, activeAccountId, mintUrl, options)
    } catch {
      return TOKEN_NOT_CHECKED
    }
  }

  async function checkTokenStatus(
    token: string,
    mintUrl: string
  ): Promise<EcashTokenValidation> {
    if (!activeAccountId) {
      return { details: 'No active account', isValid: false }
    }
    try {
      const options = await getWalletOptions()
      return await validateEcashToken(token, activeAccountId, mintUrl, options)
    } catch (error) {
      return {
        details: error instanceof Error ? error.message : 'Check failed',
        isValid: false
      }
    }
  }

  function restoreFromBackupHandler(backupJson: string) {
    if (!activeAccountId) {
      return
    }
    try {
      restoreFromBackup(activeAccountId, parseEcashBackupJson(backupJson))
      toast.success(t('ecash.success.backupRestored'))
    } catch (error) {
      if (
        error instanceof EcashBackupValidationError &&
        error.reason === 'proofs_missing'
      ) {
        toast.error(t('ecash.error.backupProofsRequired'))
        return
      }
      toast.error(t('ecash.error.backupInvalidSchema'))
    }
  }

  function clearAccountDataHandler() {
    if (!activeAccountId) {
      return
    }
    clearAccountData(activeAccountId)
    toast.success(t('ecash.success.dataCleared'))
  }

  return {
    activeAccount,
    activeAccountId,
    checkTokenStatus,
    clearAccountData: clearAccountDataHandler,
    connectToMint: connectToMintHandler,
    createMintQuote: createMintQuoteHandler,
    disconnectMint,
    mintQuotes,
    mints,
    payLightningInvoice,
    proofs,
    receiveEcash: receiveEcashHandler,
    removeAccount,
    renameAccount,
    restoreAllAccountMintsFromSeed,
    restoreFromBackup: restoreFromBackupHandler,
    restoreFromSeed: restoreFromSeedHandler,
    sendEcash: sendEcashHandler,
    transactions,
    updateTransaction: (
      transactionId: string,
      updates: Partial<EcashTransaction>
    ) => {
      if (!activeAccountId) {
        return
      }
      updateTransactionAction(activeAccountId, transactionId, updates)
    },
    validateToken
  }
}
