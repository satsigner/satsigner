import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { toast } from 'sonner-native'

import { getLargestMintBalance, getMintBalance } from '@/api/ecash'
import { MILLISATS_PER_SAT } from '@/constants/btc'
import { useEcash } from '@/hooks/useEcash'
import { useLND } from '@/hooks/useLND'
import { useNFCEmitter } from '@/hooks/useNFCEmitter'
import { t } from '@/locales'
import { isPendingMeltError } from '@/services/ecash/lightningPayment'
import { useZapFlowStore } from '@/store/zapFlow'
import type { ZapOutcome } from '@/store/zapFlow'
import type { EcashMint } from '@/types/models/Ecash'
import type {
  LNDDecodedInvoice,
  LNURLPayResponse
} from '@/types/models/Lightning'
import { selectMintRoute } from '@/utils/ecashMintRoute'
import {
  decodeLightningInvoice,
  isLightningInvoice
} from '@/utils/lightningInvoiceDecoder'
import {
  decodeLNURL,
  fetchLNURLPayDetails,
  getLNURLType,
  handleLNURLPay
} from '@/utils/lnurl'
import { sleep } from '@/utils/time'
import { getURBytesFragments } from '@/utils/ur'

const ANIMATED_QR_FRAGMENT_SIZE = 200
const ANIMATED_QR_INTERVAL_MS = 500
const NFC_MAX_SIZE = 8192
const LNURL_PAY_DELAY_MS = 1000
const LIGHTNING_URI_PREFIX = /^lightning:/i

export function useEcashSend() {
  const router = useRouter()
  const [amount, setAmount] = useState('')
  const [memo, setMemo] = useState('')
  const [comment, setComment] = useState('')
  const [invoice, setInvoice] = useState('')
  const resolveRequestId = useRef(0)
  const [generatedTokenV4, setGeneratedTokenV4] = useState('')
  const [generatedTokenV3, setGeneratedTokenV3] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [isMelting, setIsMelting] = useState(false)
  const [decodedInvoice, setDecodedInvoice] =
    useState<LNDDecodedInvoice | null>(null)
  const [isLNURLMode, setIsLNURLMode] = useState(false)
  const [lnurlDetails, setLNURLDetails] = useState<LNURLPayResponse | null>(
    null
  )
  const [isFetchingLNURL, setIsFetchingLNURL] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [showQRCode, setShowQRCode] = useState(false)
  const [animatedQR, setAnimatedQR] = useState(false)
  const [currentChunkIndex, setCurrentChunkIndex] = useState(0)
  const [tokenVersion, setTokenVersion] = useState<'v3' | 'v4'>('v4')

  const { activeAccount, mints, payLightningInvoice, proofs, sendEcash } =
    useEcash()
  const [selectedMintUrl, setSelectedMintUrl] = useState<string | null>(null)
  const selectedMint = selectedMintUrl
    ? (mints.find((m) => m.url === selectedMintUrl) ?? null)
    : mints.length === 1
      ? mints[0]
      : null
  const spendableSats = selectedMintUrl
    ? getMintBalance(selectedMintUrl, proofs)
    : getLargestMintBalance(
        mints.map((mint) => mint.url),
        proofs
      )
  const mintProofs = selectedMintUrl
    ? proofs.filter((p) => p.mintUrl === selectedMintUrl)
    : proofs

  function setSelectedMint(mint: EcashMint | null) {
    setSelectedMintUrl(mint?.url ?? null)
  }
  const { makeRequest, isConnected } = useLND()
  const {
    isHardwareSupported: nfcHardwareSupported,
    isEmitting,
    emitNFCTag
  } = useNFCEmitter()

  async function generateToken() {
    if (!amount || amount.trim() === '') {
      toast.error(t('ecash.error.invalidAmount'))
      return
    }

    const amountNum = Number.parseInt(amount, 10)
    if (Number.isNaN(amountNum) || amountNum <= 0) {
      toast.error(t('ecash.error.invalidAmount'))
      return
    }

    if (mints.length === 0) {
      toast.error(t('ecash.error.noMintConnected'))
      return
    }

    if (proofs.length === 0) {
      toast.error(t('ecash.error.noTokensToSend'))
      return
    }

    const mintBalances = mints.map((mint) => ({
      balance: getMintBalance(mint.url, proofs),
      mintUrl: mint.url,
      supportsMpp: false
    }))
    const route = selectMintRoute({
      allowMpp: false,
      amountSats: amountNum,
      mints: mintBalances,
      selectedMintUrl: mints.length === 1 ? mints[0].url : selectedMintUrl
    })
    if (route.kind !== 'single') {
      toast.error(t('ecash.error.insufficientOnMint'))
      return
    }

    setIsGenerating(true)
    setGeneratedTokenV4('')
    setGeneratedTokenV3('')
    try {
      const result = await sendEcash(route.mintUrl, amountNum, memo)
      setGeneratedTokenV4(result.token)
      setGeneratedTokenV3(result.tokenV3)
    } catch {
      // Error handling is done in the hook
    }
    setIsGenerating(false)
  }

  const generatedToken =
    tokenVersion === 'v3' ? generatedTokenV3 : generatedTokenV4

  async function meltTokens() {
    if (!invoice) {
      toast.error(t('ecash.error.invalidInvoice'))
      setStatusMessage(`Error: ${t('ecash.error.noInvoiceProvided')}`)
      return
    }

    if (mints.length === 0) {
      toast.error(t('ecash.error.noMintConnected'))
      setStatusMessage(`Error: ${t('ecash.error.noMintConnected')}`)
      return
    }

    if (proofs.length === 0) {
      toast.error(t('ecash.error.noTokensToMelt'))
      setStatusMessage(`Error: ${t('ecash.error.noTokensAvailable')}`)
      return
    }

    const amountSats = Number.parseInt(amount, 10)
    if (Number.isNaN(amountSats) || amountSats <= 0) {
      toast.error(t('ecash.error.pleaseEnterValidAmount'))
      setStatusMessage(`Error: ${t('ecash.error.pleaseEnterValidAmount')}`)
      return
    }

    setIsMelting(true)
    setStatusMessage(t('ecash.status.startingMeltProcess'))
    try {
      await meltToInvoice(amountSats)
    } catch (error) {
      handleMeltError(error)
    }
    setIsMelting(false)
  }

  async function meltToInvoice(amountSats: number) {
    const bolt11Invoice = await resolveBolt11Invoice()
    if (!bolt11Invoice) {
      return
    }

    setStatusMessage(t('ecash.status.creatingMeltQuote'))
    await payLightningInvoice(
      bolt11Invoice,
      amountSats,
      mints.length === 1 ? mints[0].url : selectedMintUrl
    )
    setStatusMessage(t('ecash.status.tokensMeltedSuccessfully'))

    setInvoice('')
    setAmount('')
    toast.success(t('ecash.success.tokensMelted'))
    leaveSendScreen(bolt11Invoice, 'success')
  }

  // A zap returns to the note it came from; any other payment to the wallet.
  function leaveSendScreen(paidInvoice: string, outcome: ZapOutcome) {
    const isZap = useZapFlowStore
      .getState()
      .reportZapOutcome(paidInvoice, outcome)
    if (isZap) {
      router.back()
      return
    }
    router.dismissTo('/signer/ecash')
  }

  async function resolveBolt11Invoice(): Promise<string | null> {
    if (isLNURLMode && lnurlDetails) {
      if (!amount) {
        toast.error(t('ecash.error.pleaseEnterAmount'))
        setStatusMessage(`Error: ${t('ecash.error.noAmountEntered')}`)
        return null
      }

      const amountSats = Number.parseInt(amount, 10)
      if (Number.isNaN(amountSats) || amountSats <= 0) {
        toast.error(t('ecash.error.pleaseEnterValidAmount'))
        setStatusMessage(`Error: ${t('ecash.error.pleaseEnterValidAmount')}`)
        return null
      }

      setStatusMessage(t('ecash.status.requestingLnurlInvoice'))
      const bolt11 = await handleLNURLPay(
        invoice,
        amountSats,
        comment || undefined
      )
      setStatusMessage(t('ecash.status.lnurlInvoiceReceived'))

      await sleep(LNURL_PAY_DELAY_MS)
      return bolt11
    }

    setStatusMessage(t('ecash.status.usingBolt11Invoice'))
    return invoice
  }

  // A pending melt may still pay: the form is cleared and left, so a second
  // tap cannot pay the same invoice (or a fresh LNURL one) again.
  function finishPendingMelt(message: string) {
    const pendingInvoice = invoice
    setInvoice('')
    setAmount('')
    setStatusMessage(message)
    toast.info(message)
    leaveSendScreen(pendingInvoice, 'pending')
  }

  function handleMeltError(error: unknown) {
    if (isPendingMeltError(error)) {
      finishPendingMelt(error instanceof Error ? error.message : '')
      return
    }
    if (!(error instanceof Error)) {
      setStatusMessage(`Error: ${t('ecash.error.unknownError')}`)
      toast.error(t('ecash.error.lnurlPaymentFailed'))
      return
    }

    const msg = error.message
    if (msg.includes('404') || msg.includes('Not Found')) {
      setStatusMessage(`Error: ${t('ecash.error.paymentRequestExpired')}`)
      toast.error(t('ecash.error.paymentRequestExpiredMessage'))
    } else if (msg.includes('amount')) {
      setStatusMessage(`Error: ${msg}`)
      toast.error(msg)
    } else if (msg.includes('no_route')) {
      setStatusMessage(`Error: ${t('ecash.error.noPaymentRoute')}`)
      toast.error(t('ecash.error.noPaymentRouteMessage'))
    } else if (msg.includes('insufficient_balance')) {
      setStatusMessage(`Error: ${t('ecash.error.insufficientBalance')}`)
      toast.error(t('ecash.error.insufficientBalance'))
    } else if (msg.includes('payment_failed')) {
      setStatusMessage(
        `Error: ${t('ecash.error.lightningPaymentFailedStatus')}`
      )
      toast.error(t('ecash.error.lightningPaymentFailed'))
    } else if (msg.includes('melt proofs')) {
      const specificError =
        msg.split(': ').pop() || t('ecash.error.unknownMeltError')
      setStatusMessage(`Error: ${specificError}`)
      toast.error(`${t('ecash.error.meltFailed')}: ${specificError}`)
    } else {
      setStatusMessage(`Error: ${msg}`)
      toast.error(msg)
    }
  }

  // Each edit starts a new resolution; a slower answer for older text must
  // not set the amount or details the payment and its MPP split then use.
  async function handleInvoiceChange(text: string) {
    resolveRequestId.current += 1
    const requestId = resolveRequestId.current
    const isCurrentRequest = () => requestId === resolveRequestId.current
    setInvoice(text)
    setDecodedInvoice(null)
    setLNURLDetails(null)
    setIsFetchingLNURL(false)

    const cleanText = text.trim()
    if (!cleanText) {
      return 'unsupported'
    }

    const { isLNURL: isLNURLInput, type: lnurlType } = getLNURLType(cleanText)
    if (isLNURLInput && lnurlType === 'pay') {
      setIsLNURLMode(true)
      setIsFetchingLNURL(true)
      try {
        const url = decodeLNURL(cleanText)
        const details = await fetchLNURLPayDetails(url)
        applyLnurlDetails(details, isCurrentRequest)
      } catch {
        applyLnurlDetails(null, isCurrentRequest)
        return 'unresolved'
      }
      return 'lnurlPay'
    }

    if (isLNURLInput && lnurlType === 'withdraw') {
      toast.error(t('ecash.error.lnurlWithdrawInSendTab'))
      return 'lnurlWithdraw'
    }

    if (!isLightningInvoice(cleanText)) {
      setIsLNURLMode(false)
      return 'unsupported'
    }

    setIsLNURLMode(false)

    try {
      const decoded = decodeLightningInvoice(cleanText)
      setDecodedInvoice(decoded)
      if (decoded.num_satoshis) {
        setAmount(decoded.num_satoshis)
      }
    } catch {
      if (!isConnected) {
        setDecodedInvoice(null)
        toast.warning(t('ecash.error.invoiceDecodeFailed'))
        return 'unresolved'
      }
      try {
        const lndDecoded = await makeRequest<LNDDecodedInvoice>(
          `/v1/payreq/${cleanText}`
        )
        applyDecodedInvoice(lndDecoded, isCurrentRequest)
      } catch {
        applyDecodedInvoice(null, isCurrentRequest)
        return 'unresolved'
      }
    }
    return 'invoice'
  }

  // Unlike typing, a paste or scan fills the whole field at once, so it tells
  // the user whether the content is something this screen can pay.
  async function applyInvoiceInput(text: string, successMessage: string) {
    const inputKind = await handleInvoiceChange(
      text.trim().replace(LIGHTNING_URI_PREFIX, '')
    )
    if (inputKind === 'invoice' || inputKind === 'lnurlPay') {
      toast.success(successMessage)
      return
    }
    // The failed decode or lookup was already reported.
    if (inputKind === 'unresolved') {
      return
    }
    // What this screen can't pay is not left in the field.
    setInvoice('')
    if (inputKind === 'unsupported') {
      toast.error(t('ecash.error.unsupportedInvoiceInput'))
    }
  }

  function applyLnurlDetails(
    details: LNURLPayResponse | null,
    isCurrentRequest: () => boolean
  ) {
    if (!isCurrentRequest()) {
      return
    }
    setLNURLDetails(details)
    setIsFetchingLNURL(false)
    if (details?.minSendable) {
      setAmount(Math.ceil(details.minSendable / MILLISATS_PER_SAT).toString())
    }
  }

  function applyDecodedInvoice(
    decoded: LNDDecodedInvoice | null,
    isCurrentRequest: () => boolean
  ) {
    if (!isCurrentRequest()) {
      return
    }
    setDecodedInvoice(decoded)
    if (!decoded) {
      toast.warning(t('ecash.error.invoiceDecodeFailed'))
      return
    }
    if (decoded.num_satoshis) {
      setAmount(decoded.num_satoshis)
    }
  }

  async function emitNFC() {
    if (!generatedToken) {
      toast.error(t('ecash.error.noTokenToEmit'))
      return
    }

    if (!nfcHardwareSupported) {
      toast.error(t('ecash.error.nfcNotAvailable'))
      return
    }

    const statsRef: { value: unknown } = { value: undefined }
    try {
      statsRef.value = await emitNFCTag(generatedToken, { kind: 'cashu' })
    } catch {
      toast.error(t('ecash.error.nfcEmissionFailed'))
      return
    }

    if (!statsRef.value && generatedToken.length > NFC_MAX_SIZE) {
      toast.warning(t('ecash.warning.tokenTruncated'))
    } else {
      toast.success(t('ecash.success.tokenEmitted'))
    }
  }

  function getTokenURFragments(
    fragmentSize = ANIMATED_QR_FRAGMENT_SIZE
  ): string[] {
    if (!generatedToken) {
      return []
    }
    try {
      return getURBytesFragments(generatedToken, fragmentSize)
    } catch {
      // Fall back to the raw token as a single static QR if UR encoding
      // fails for any reason. This preserves the copy/NFC path.
      return [generatedToken]
    }
  }

  function getQRValue(chunks: string[]): string {
    if (!generatedToken) {
      return ''
    }
    if (animatedQR && chunks.length > 1) {
      return chunks[currentChunkIndex % chunks.length] ?? generatedToken
    }
    return generatedToken
  }

  const amountNum = Number.parseInt(amount, 10)
  const mintBalances = mints.map((mint) => ({
    balance: getMintBalance(mint.url, proofs),
    mintUrl: mint.url,
    supportsMpp: false
  }))
  const tokenRoute =
    !Number.isNaN(amountNum) && amountNum > 0
      ? selectMintRoute({
          allowMpp: false,
          amountSats: amountNum,
          mints: mintBalances,
          selectedMintUrl: mints.length === 1 ? mints[0].url : selectedMintUrl
        })
      : null

  return {
    activeAccount,
    amount,
    animatedQR,
    applyInvoiceInput,
    comment,
    currentChunkIndex,
    decodedInvoice,
    emitNFC,
    generateToken,
    generatedToken,
    getQRValue,
    getTokenURFragments,
    handleInvoiceChange,
    invoice,
    isEmitting,
    isFetchingLNURL,
    isGenerating,
    isLNURLMode,
    isMelting,
    lnurlDetails,
    meltTokens,
    memo,
    mintProofs,
    mints,
    nfcHardwareSupported,
    proofs,
    selectedMint,
    setAmount,
    setAnimatedQR,
    setComment,
    setCurrentChunkIndex,
    setMemo,
    setSelectedMint,
    setShowQRCode,
    setTokenVersion,
    showQRCode,
    spendableSats,
    statusMessage,
    tokenRoute,
    tokenVersion
  }
}

export { ANIMATED_QR_INTERVAL_MS }
