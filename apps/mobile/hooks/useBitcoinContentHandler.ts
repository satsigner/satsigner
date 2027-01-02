import { useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { Psbt } from 'react-native-bdk-sdk'
import { useShallow } from 'zustand/react/shallow'

import { UNSET_OUTPUT_AMOUNT_SATS } from '@/constants/btc'
import { useAccountKeyFingerprintsLoader } from '@/hooks/useAccountKeyFingerprints'
import { t } from '@/locales'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useBlockchainStore } from '@/store/blockchain'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { useWifSweepDraftStore } from '@/store/wifSweepDraft'
import type { Account } from '@/types/models/Account'
import type { DetectedContent } from '@/utils/contentDetector'
import {
  applyScannedPsbt,
  commitAddressOnly,
  commitBitcoinUriToIoPreview,
  commitDustBitcoinUri,
  extractPayjoinUriFromContent,
  getBitcoinContentHref,
  isDustPaymentAmount,
  parseScannedPaymentUri,
  psbtContentToBase64,
  startNewDraft,
  startSignedTransactionDraft
} from '@/utils/contentProcessor'
import type {
  BitcoinContentActions,
  BitcoinContentTarget,
  BitcoinUriExceedsBalancePromptInfo
} from '@/utils/contentProcessor'
import { hasAnySignature } from '@/utils/psbt'
import type { KeyFingerprintsByAccount } from '@/utils/psbt'

type UseBitcoinContentHandlerProps = {
  accountId: string
  account: Account | undefined
  closePasteModal?: () => void
  onError: (message: string) => void
  onInfo: (message: string) => void
  onSuccess: (message: string) => void
}

type ScannedPrivateKeyChoice = 'cancel' | 'import' | 'sweep'

// Content that builds a transaction replaces the account's current draft,
// but only once the user goes ahead with it.
const DRAFT_REPLACING_TYPES = new Set<DetectedContent['type']>([
  'bitcoin_address',
  'psbt'
])

function committedOutcome(payjoinUri: string | undefined) {
  return payjoinUri ? 'committed_payjoin' : 'committed'
}

async function commitScannedBitcoinUri(
  content: DetectedContent,
  actions: BitcoinContentActions,
  target: BitcoinContentTarget
) {
  const payjoinUri = extractPayjoinUriFromContent(content)
  const request = parseScannedPaymentUri(content, payjoinUri)
  if (!request) {
    return 'unreadable'
  }

  if (isDustPaymentAmount(request.amountSats)) {
    startNewDraft(actions, target.accountId)
    commitDustBitcoinUri(actions, target, request, payjoinUri)
    return committedOutcome(payjoinUri)
  }

  const balance = target.account?.summary?.balance
  if (balance === undefined || request.amountSats <= balance) {
    startNewDraft(actions, target.accountId)
    commitBitcoinUriToIoPreview(actions, target, request, payjoinUri)
    return committedOutcome(payjoinUri)
  }

  if (!actions.promptBitcoinUriExceedsBalance) {
    return 'skipped'
  }
  const choice = await actions.promptBitcoinUriExceedsBalance({
    address: request.address,
    availableBalanceSats: balance,
    label: request.label,
    requestedAmountSats: request.amountSats
  })
  if (choice === 'cancel') {
    return 'skipped'
  }
  startNewDraft(actions, target.accountId)
  commitBitcoinUriToIoPreview(
    actions,
    target,
    { ...request, amountSats: UNSET_OUTPUT_AMOUNT_SATS },
    payjoinUri
  )
  return committedOutcome(payjoinUri)
}

async function processBitcoinContent(
  content: DetectedContent,
  actions: BitcoinContentActions,
  target: BitcoinContentTarget,
  ensureKeyFingerprints: () => Promise<KeyFingerprintsByAccount>
) {
  if (content.type === 'bitcoin_uri') {
    return commitScannedBitcoinUri(content, actions, target)
  }

  if (DRAFT_REPLACING_TYPES.has(content.type)) {
    startNewDraft(actions, target.accountId)
  }

  if (content.type === 'bitcoin_transaction') {
    if (!hasAnySignature(content.cleaned)) {
      return 'unsigned'
    }
    startSignedTransactionDraft(actions, target.accountId, content.cleaned)
  }

  const href = getBitcoinContentHref(content, target.accountId)
  if (href) {
    actions.navigate(href)
  }

  if (content.type === 'psbt' && target.account) {
    const originalPsbt = applyScannedPsbt(
      psbtContentToBase64(content.cleaned),
      actions,
      target.account,
      await ensureKeyFingerprints()
    )
    if (originalPsbt) {
      actions.setPsbt?.(new Psbt(originalPsbt))
    }
    return
  }

  if (content.type === 'bitcoin_address') {
    commitAddressOnly(actions, target, content.cleaned)
  }
}

export function useBitcoinContentHandler({
  accountId,
  account,
  closePasteModal,
  onError,
  onInfo,
  onSuccess
}: UseBitcoinContentHandlerProps) {
  const router = useRouter()
  const ensureKeyFingerprints = useAccountKeyFingerprintsLoader(
    account ? [account] : []
  )
  const nextBlockFee = useBlockchainStore((state) => state.nextBlockFee)

  const [
    clearTransaction,
    addOutput,
    addInput,
    setFeeRate,
    setRbf,
    setSignedPsbts,
    setSignedTx,
    setPsbt,
    setAccountId,
    setPayjoinUri
  ] = useTransactionBuilderStore(
    useShallow((state) => [
      state.clearTransaction,
      state.addOutput,
      state.addInput,
      state.setFeeRate,
      state.setRbf,
      state.setSignedPsbts,
      state.setSignedTx,
      state.setPsbt,
      state.setAccountId,
      state.setPayjoinUri
    ])
  )

  const [uriExceedsBalanceModal, setUriExceedsBalanceModal] =
    useState<BitcoinUriExceedsBalancePromptInfo | null>(null)
  const [scannedPrivateKey, setScannedPrivateKey] = useState<string | null>(
    null
  )
  const uriBalanceResolverRef = useRef<
    ((choice: 'cancel' | 'without_amount') => void) | null
  >(null)

  const promptBitcoinUriExceedsBalance = useCallback(
    (info: BitcoinUriExceedsBalancePromptInfo) => {
      closePasteModal?.()
      return new Promise<'cancel' | 'without_amount'>((resolve) => {
        uriBalanceResolverRef.current = resolve
        setUriExceedsBalanceModal(info)
      })
    },
    [closePasteModal]
  )

  const resolveUriExceedsBalancePrompt = useCallback(
    (choice: 'cancel' | 'without_amount') => {
      setUriExceedsBalanceModal(null)
      uriBalanceResolverRef.current?.(choice)
      uriBalanceResolverRef.current = null
    },
    []
  )

  const resolveScannedPrivateKeyPrompt = useCallback(
    (choice: ScannedPrivateKeyChoice) => {
      const key = scannedPrivateKey
      setScannedPrivateKey(null)
      if (!key || choice === 'cancel') {
        return
      }
      if (choice === 'sweep') {
        useWifSweepDraftStore
          .getState()
          .setDraft({ destinationAccountId: accountId, rawKey: key })
        router.navigate('/signer/bitcoin/sweep')
        return
      }
      useAccountBuilderStore.getState().clearAccount()
      useWifSweepDraftStore.getState().setDraft({ rawKey: key })
      router.navigate('/signer/bitcoin/account/add/import/wif/0')
    },
    [accountId, router, scannedPrivateKey]
  )

  const handleContentScanned = useCallback(
    async (content: DetectedContent) => {
      if (!content.isValid) {
        onError(t('camera.invalidContent', { context: 'bitcoin' }))
        return
      }

      if (content.type === 'incompatible') {
        onError(t('paste.error.incompatibleContent'))
        return
      }

      if (content.type === 'bitcoin_wif' || content.type === 'bitcoin_bip38') {
        closePasteModal?.()
        setScannedPrivateKey(content.cleaned)
        return
      }

      if (
        content.type === 'bitcoin_descriptor' ||
        content.type === 'extended_public_key'
      ) {
        onInfo(t('watchonly.info.creatingWatchOnlyAccount'))
      }

      try {
        const outcome = await processBitcoinContent(
          content,
          {
            addInput,
            addOutput,
            clearTransaction,
            navigate: (path) => router.navigate(path),
            promptBitcoinUriExceedsBalance,
            setAccountId,
            setFeeRate,
            setPayjoinUri,
            setPsbt,
            setRbf,
            setSignedPsbts,
            setSignedTx
          },
          { account, accountId, nextBlockFee },
          ensureKeyFingerprints
        )
        if (outcome === 'committed_payjoin') {
          onSuccess(t('transaction.build.payjoin.uriDetected'))
        }
        if (outcome === 'unreadable') {
          onError(t('transaction.error.noValidAddressFound'))
        }
        if (outcome === 'unsigned') {
          onError(t('transaction.preview.unsignedPsbt'))
        }
      } catch {
        onError(t('camera.error.processFailed'))
      }
    },
    [
      account,
      accountId,
      addInput,
      addOutput,
      clearTransaction,
      closePasteModal,
      ensureKeyFingerprints,
      nextBlockFee,
      onError,
      onInfo,
      onSuccess,
      promptBitcoinUriExceedsBalance,
      router,
      setAccountId,
      setFeeRate,
      setPayjoinUri,
      setPsbt,
      setRbf,
      setSignedPsbts,
      setSignedTx
    ]
  )

  return {
    handleContentScanned,
    resolveScannedPrivateKeyPrompt,
    resolveUriExceedsBalancePrompt,
    scannedPrivateKeyModalVisible: scannedPrivateKey !== null,
    uriExceedsBalanceModal
  }
}
