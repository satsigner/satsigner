import type { BottomSheetMethods } from '@gorhom/bottom-sheet/lib/typescript/types'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, TextInput } from 'react-native'
import type { ViewInstance } from 'react-native'
import { KeychainKind, Psbt } from 'react-native-bdk-sdk'
import type { BdkWallet } from 'react-native-bdk-sdk'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { processManualOriginalPsbt } from '@/api/payjoin'
import { SSIconSuccess } from '@/components/icons'
import SSAccountPasswordPrompt from '@/components/SSAccountPasswordPrompt'
import SSAddressDisplay from '@/components/SSAddressDisplay'
import SSButton from '@/components/SSButton'
import SSEllipsisAnimation from '@/components/SSEllipsisAnimation'
import SSLoader from '@/components/SSLoader'
import SSNFCModal from '@/components/SSNFCModal'
import SSNumberInput from '@/components/SSNumberInput'
import SSPriceDateSheet from '@/components/SSPriceDateSheet'
import SSPsbtTransport from '@/components/SSPsbtTransport'
import SSReceiveShareCard from '@/components/SSReceiveShareCard'
import SSShareableQR from '@/components/SSShareableQR'
import SSShareButton from '@/components/SSShareButton'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { SATS_PER_BITCOIN } from '@/constants/btc'
import { MAX_SUPPLY_SATS } from '@/constants/consensus'
import {
  PAYJOIN_DEFAULT_PJOS,
  PAYJOIN_MIN_RECEIVE_SATS
} from '@/constants/payjoin'
import { FIAT_DATA_SETTINGS_ROUTE } from '@/constants/routes'
import { useAccountPasswordPrompt } from '@/hooks/useAccountPasswordPrompt'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useAccountWalletLoad } from '@/hooks/useGetAccountWallet'
import useGetFirstUnusedAddress from '@/hooks/useGetFirstUnusedAddress'
import { useNFCEmitter } from '@/hooks/useNFCEmitter'
import useNostrSync from '@/hooks/useNostrSync'
import { useNow } from '@/hooks/useNow'
import {
  usePayjoinReceiver,
  walletCanContributeToPayjoin
} from '@/hooks/usePayjoinReceiver'
import { usePriceAtDate } from '@/hooks/usePriceAtDate'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { fetchRawTransactions } from '@/services/rawTransactions'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import { useSettingsStore } from '@/store/settings'
import { Colors, Typography } from '@/styles'
import type { Label } from '@/types/bips/329'
import type { Account } from '@/types/models/Account'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import type { PayjoinSession } from '@/types/payjoin'
import { signAccountPsbt } from '@/utils/accountSigning'
import { isAddressUsed } from '@/utils/address'
import { bitcoinjsNetwork } from '@/utils/bitcoin'
import { cleanDecimalInput } from '@/utils/decimalInput'
import { SigningCancelledError } from '@/utils/errors'
import {
  findExternalAddressIndex,
  hasSingleExternalAddress,
  receiveAddressPath,
  resolveReceiveAddressSelection
} from '@/utils/externalAddress'
import { fiatToSats, resolveFiatModeSats, satsToFiat } from '@/utils/fiat'
import { formatDate, formatNumber } from '@/utils/format'
import { formatPayjoinExpiringLabel } from '@/utils/payjoinExpiry'
import { isPayjoinSuccess } from '@/utils/payjoinSessionStatus'
import { preparePayjoinPsbtForWalletSign } from '@/utils/payjoinSign'
import { parsePayjoinUri } from '@/utils/payjoinUri'
import { buildPayjoinWalletCallbacks } from '@/utils/payjoinWallet'
import { isSamePriceDay } from '@/utils/priceAtDate'
import { shouldSaveReceiveLabel } from '@/utils/receiveAddressLabel'
import { appendLabelNote, buildPriceLabelNote } from '@/utils/receivePriceLabel'
import {
  buildReceiveQrUri,
  parseReceiveAmountSats,
  shouldIncludePayjoinInUri
} from '@/utils/receiveQrUri'
import { getReceiveShareDetails } from '@/utils/receiveShare'

function amountSatsFromPayjoinSession(
  session?: PayjoinSession | null
): number | undefined {
  if (!session) {
    return undefined
  }
  if (session.amountSats && session.amountSats > 0) {
    return session.amountSats
  }
  const parsed = parsePayjoinUri(session.uri)
  const amountBtc = parsed.params?.amountBtc
  if (amountBtc && amountBtc > 0) {
    return Math.round(amountBtc * SATS_PER_BITCOIN)
  }
  return undefined
}

function labelFromPayjoinSession(
  session?: PayjoinSession | null
): string | undefined {
  if (!session) {
    return undefined
  }
  if (session.label) {
    return session.label
  }
  return parsePayjoinUri(session.uri).params?.label
}

const PAYJOIN_PENDING_STATUS_KEYS = new Set([
  'receive.payjoin.status.contributing',
  'receive.payjoin.status.initializing',
  'receive.payjoin.status.negotiating',
  'receive.payjoin.status.polling',
  'receive.payjoin.status.receivedOriginal',
  'receive.payjoin.status.waiting'
])

function payjoinReceiveHintKey(statusLabelKey: string): string | null {
  if (statusLabelKey === 'receive.payjoin.status.waiting') {
    return 'receive.payjoin.status.waitingHint'
  }
  if (statusLabelKey === 'receive.payjoin.status.polling') {
    return 'receive.payjoin.status.pollingHint'
  }
  if (
    statusLabelKey === 'receive.payjoin.status.receivedOriginal' ||
    statusLabelKey === 'receive.payjoin.status.contributing' ||
    statusLabelKey === 'receive.payjoin.status.negotiating'
  ) {
    return 'receive.payjoin.status.contributingHint'
  }
  return null
}

function getActiveReceiverSession(accountId: string | undefined) {
  return accountId
    ? usePayjoinSessionsStore.getState().getActiveReceiverSession(accountId)
    : undefined
}

function peekNextExternalAddress(
  wallet: BdkWallet,
  account: Account,
  currentIndex?: number
) {
  const nextIndex = (currentIndex || 0) + 1
  const newAddressInfo = wallet.peekAddress(KeychainKind.External, nextIndex)
  const address = newAddressInfo?.address ?? ''
  return {
    localAddress: address,
    localAddressNumber: nextIndex,
    localAddressPath: receiveAddressPath(
      account.keys[0]?.derivationPath,
      nextIndex
    ),
    localAddressQR: address ? `bitcoin:${address}` : ''
  }
}

function findAddressLabel(addresses: Account['addresses'], address: string) {
  return addresses.find((addr) => addr.address === address)?.label || ''
}

// Addresses past the derived window keep their label only in account.labels.
function findSavedLabel(account: Account, address: string) {
  return (
    findAddressLabel(account.addresses, address) ||
    account.labels[address]?.label ||
    ''
  )
}

export default function Receive() {
  const { id } = useLocalSearchParams<AccountSearchParams>()
  const router = useRouter()

  const [account, setAddrLabel] = useAccountsStore(
    useShallow((state) => [
      state.accounts.find((account) => account.id === id),
      state.setAddrLabel
    ])
  )
  const {
    hasFailed: hasWalletLoadFailed,
    reload: reloadWallet,
    wallet
  } = useAccountWalletLoad(id)
  const passwordPrompt = useAccountPasswordPrompt()
  const { sendLabelsToNostr } = useNostrSync()
  const existingPayjoinSession = getActiveReceiverSession(id)

  const [addressData, setAddressData] = useState<{
    localAddress?: string
    localAddressNumber?: number
    localAddressQR?: string
    localAddressPath?: string
  }>(() => {
    const addr = existingPayjoinSession?.address
    if (!addr) {
      return {}
    }
    return {
      localAddress: addr,
      localAddressQR: `bitcoin:${addr}`
    }
  })

  const {
    localAddress,
    localAddressNumber: storedAddressNumber,
    localAddressQR,
    localAddressPath: storedAddressPath
  } = addressData
  const localAddressNumber =
    storedAddressNumber ??
    (wallet && localAddress
      ? findExternalAddressIndex(wallet, localAddress)
      : undefined)
  const localAddressPath =
    storedAddressPath ??
    (account && localAddressNumber !== undefined
      ? receiveAddressPath(account.keys[0]?.derivationPath, localAddressNumber)
      : undefined)
  const [localCustomAmount, setLocalCustomAmount] = useState<string>(() => {
    const sats = amountSatsFromPayjoinSession(existingPayjoinSession)
    return sats ? String(sats) : ''
  })
  const [localFiatAmount, setLocalFiatAmount] = useState<string>()
  const [amountMode, setAmountMode] = useState<'sats' | 'fiat'>('sats')
  const [localLabel, setLocalLabel] = useState<string>(
    () => labelFromPayjoinSession(existingPayjoinSession) ?? ''
  )
  const [isGenerating, setIsGenerating] = useState(false)
  const [includeLabel, setIncludeLabel] = useState(true)
  const [includeAmount] = useState(true)
  const [includeBitcoinPrefix, setIncludeBitcoinPrefix] = useState(true)
  const [includePayjoin, setIncludePayjoin] = useState(true)
  const [isLoading, setIsLoading] = useState(
    () => !existingPayjoinSession?.address
  )
  const [isManualAddress, setIsManualAddress] = useState(
    () => !!existingPayjoinSession?.address
  )
  // Distinguishes "user turned Payjoin off" from "we auto-disabled while UTXOs
  // were still empty on first paint" so we can re-enable once coins appear.
  const userSetPayjoinRef = useRef(false)
  const shareCardRef = useRef<ViewInstance>(null)

  // Master switch is read-only here; per-invoice control is local `includePayjoin`.
  const payjoinEnabled = useSettingsStore((state) => state.payjoinEnabled)
  const payjoinCoordinationMode = useSettingsStore(
    (state) => state.payjoinCoordinationMode
  )
  const isManualPayjoin = payjoinCoordinationMode === 'manual'

  const accountUtxos = account?.utxos ?? []
  const canContributePayjoin = walletCanContributeToPayjoin(
    accountUtxos,
    account?.transactions ?? []
  )
  const [manualProposalPsbt, setManualProposalPsbt] = useState<string | null>(
    null
  )
  const [manualBusy, setManualBusy] = useState(false)

  const { isHardwareSupported: nfcHardwareSupported } = useNFCEmitter()
  const [nfcModalVisible, setNfcModalVisible] = useState(false)

  const { btcPrice, fiatCurrency, fiatEnabled } = useDisplayPreferences()
  const priceDateSheetRef = useRef<BottomSheetMethods>(null)
  const [priceDate, setPriceDate] = useState<Date>()
  const [pendingPriceDate, setPendingPriceDate] = useState(() => new Date())
  const [priceDatePickerKey, setPriceDatePickerKey] = useState(0)
  const datedPrice = usePriceAtDate(priceDate, fiatCurrency)
  const pendingPrice = usePriceAtDate(pendingPriceDate, fiatCurrency)
  const conversionPrice = priceDate ? (datedPrice.price ?? 0) : btcPrice
  const conversionEnabled = Boolean(priceDate) || fiatEnabled

  const saveLabelTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )

  const effectiveCustomAmount =
    amountMode === 'fiat'
      ? resolveFiatModeSats(
          localCustomAmount,
          localFiatAmount ?? '',
          conversionPrice
        )
      : localCustomAmount

  const amountSatsForPayjoin = includeAmount
    ? parseReceiveAmountSats(effectiveCustomAmount)
    : undefined

  // A protected account asks for its password when the sender's proposal
  // arrives; the screen is open and in the foreground while it polls.
  async function signPayjoinPsbt(psbtBase64: string) {
    if (!wallet || !account) {
      return psbtBase64
    }
    const { server } = useBlockchainStore.getState().configs[account.network]
    const prepared = await preparePayjoinPsbtForWalletSign({
      fetchPrevTxHexes: (txids) => fetchRawTransactions(txids, server),
      getPrevTxHex: (txid) => wallet.getTx(txid),
      psbtBase64,
      utxos: account.utxos ?? []
    })
    const proposal = new Psbt(prepared)
    const outcome = await signAccountPsbt({
      account,
      psbt: proposal,
      reason: t('accountPassword.reason.payjoinReceive'),
      requestSecrets: passwordPrompt.requestAccountSecrets,
      wallet
    })
    if (outcome === 'cancelled') {
      throw new SigningCancelledError('payjoin receive signing cancelled')
    }
    return proposal.toBase64()
  }

  const {
    canContribute,
    payjoinUri,
    session: payjoinSession,
    statusLabelKey,
    negotiating: payjoinNegotiating
  } = usePayjoinReceiver({
    account,
    accountId: id,
    address:
      !isManualPayjoin &&
      includePayjoin &&
      payjoinEnabled &&
      canContributePayjoin
        ? localAddress
        : undefined,
    amountSats: amountSatsForPayjoin,
    label: includeLabel ? localLabel : undefined,
    signPsbt: signPayjoinPsbt,
    utxos: accountUtxos
  })
  const payjoinHintKey = statusLabelKey
    ? payjoinReceiveHintKey(statusLabelKey)
    : null

  async function importManualOriginal(
    originalPsbtBase64: string,
    account: Account,
    localAddress: string
  ) {
    const store = usePayjoinSessionsStore.getState()
    const callbacks = buildPayjoinWalletCallbacks({
      hasSeenInput: (outpoint) => store.hasSeenInput(outpoint),
      markInputSeen: (outpoint) => store.markInputSeen(outpoint),
      network: bitcoinjsNetwork(account.network),
      ownedAddresses: [
        localAddress,
        ...(account.addresses ?? []).map((a) => a.address)
      ],
      signPsbt: signPayjoinPsbt,
      transactions: account.transactions ?? [],
      utxos: accountUtxos
    })
    const result = await processManualOriginalPsbt({
      callbacks,
      disableOutputSubstitution: PAYJOIN_DEFAULT_PJOS === 0,
      originalPsbtBase64: originalPsbtBase64,
      ownedScriptsHex: callbacks.ownedScriptsHex,
      receiveAddress: localAddress,
      seenOutpoints: []
    })
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setManualProposalPsbt(result.proposalPsbtBase64)
    toast.success(t('receive.payjoin.manual.proposalReady'))
  }

  async function handleImportManualOriginal(originalPsbtBase64: string) {
    if (!account || !localAddress || !wallet) {
      toast.error(t('receive.payjoin.manual.missingAddress'))
      return
    }
    setManualBusy(true)
    await importManualOriginal(
      originalPsbtBase64,
      account,
      localAddress
    ).finally(() => setManualBusy(false))
  }

  const nowMs = useNow()
  const addressPayjoinSession =
    payjoinSession?.address === localAddress ? payjoinSession : undefined
  const payjoinExpiringLabel = formatPayjoinExpiringLabel(
    addressPayjoinSession?.expiresAt,
    nowMs
  )
  const payjoinCompleted =
    !!payjoinSession && isPayjoinSuccess(payjoinSession.status)
  const advertisePayjoinInQr = shouldIncludePayjoinInUri({
    amountSats: amountSatsForPayjoin
  })
  const showPayjoinControls =
    account?.policyType === 'singlesig' && payjoinEnabled
  const showBelowMinReceiveHint =
    includePayjoin &&
    payjoinEnabled &&
    !isManualPayjoin &&
    canContribute &&
    amountSatsForPayjoin !== undefined &&
    !advertisePayjoinInQr
  const celebratedPayjoinIdRef = useRef<string | null>(null)

  // Auto-toggle payjoin when contribution eligibility changes (not during render —
  // siblings like TotalTransactions stay mounted under the account stack).
  useEffect(() => {
    if (!canContribute && includePayjoin) {
      setIncludePayjoin(false)
      return
    }
    if (
      canContribute &&
      !userSetPayjoinRef.current &&
      payjoinEnabled &&
      !includePayjoin
    ) {
      setIncludePayjoin(true)
    }
  }, [canContribute, includePayjoin, payjoinEnabled])

  // Hydrate amount/label once when a resumed session appears.
  const hydratedSessionIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (!payjoinSession?.id) {
      return
    }
    if (hydratedSessionIdRef.current === payjoinSession.id) {
      return
    }
    hydratedSessionIdRef.current = payjoinSession.id
    const sats = amountSatsFromPayjoinSession(payjoinSession)
    if (sats && (!localCustomAmount || Number(localCustomAmount) <= 0)) {
      setLocalCustomAmount(String(sats))
    }
    const sessionLabel = labelFromPayjoinSession(payjoinSession)
    if (sessionLabel && !localLabel) {
      setLocalLabel(sessionLabel)
    }
  }, [localCustomAmount, localLabel, payjoinSession])

  const localFinalAddressQR = buildReceiveQrUri({
    amountSats: amountSatsForPayjoin,
    includeBitcoinPrefix,
    includeLabel,
    includePayjoin,
    label: localLabel,
    localAddress,
    localAddressQR,
    payjoinEnabled,
    payjoinSessionAddress: payjoinSession?.address,
    payjoinSessionStatus: payjoinSession?.status,
    payjoinSessionUri: payjoinSession?.uri,
    payjoinUri
  })

  // BIP77 pj= URIs are long — H ecl overflows and yields no QR.
  const qrEcl = localFinalAddressQR.toLowerCase().includes('pj=') ? 'L' : 'H'

  const { addressInfo } = useGetFirstUnusedAddress(wallet, account)

  // Load / pin receive address after first-unused (or active session) resolves.
  useEffect(() => {
    if (isManualAddress) {
      return
    }
    if (addressInfo === null) {
      if (!isLoading) {
        setIsLoading(true)
      }
      return
    }
    if (!wallet || !account || !addressInfo.address) {
      return
    }
    const activeSession = getActiveReceiverSession(id)
    const selection = resolveReceiveAddressSelection({
      derivationPath: account.keys[0]?.derivationPath,
      fallback: {
        address: addressInfo.address,
        index: addressInfo.index
      },
      preferredAddress: activeSession?.address,
      wallet
    })
    setAddressData({
      localAddress: selection.address,
      localAddressNumber: selection.index,
      localAddressPath: selection.path,
      localAddressQR: selection.qrUri
    })
    const existingAddress = account.addresses.find(
      (addr) => addr.address === selection.address
    )
    if (existingAddress?.label) {
      setLocalLabel(existingAddress.label)
    }
    setIsManualAddress(true)
    setIsLoading(false)
  }, [account, addressInfo, id, isLoading, isManualAddress, wallet])

  // Completion toast/haptics are external side effects — keep a narrow effect.
  useEffect(() => {
    if (!payjoinCompleted || !payjoinSession?.id) {
      return
    }
    if (celebratedPayjoinIdRef.current === payjoinSession.id) {
      return
    }
    celebratedPayjoinIdRef.current = payjoinSession.id
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    toast.success(t('receive.payjoin.completed.toast'))
  }, [payjoinCompleted, payjoinSession?.id])

  function generateAnotherAddress() {
    if (!wallet || !account) {
      return
    }

    setIsGenerating(true)
    try {
      const nextAddressData = peekNextExternalAddress(
        wallet,
        account,
        localAddressNumber
      )
      setAddressData(nextAddressData)
      setLocalLabel(
        findAddressLabel(account.addresses, nextAddressData.localAddress)
      )
      setIsManualAddress(true)
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : t('receive.error.generateAddress')
      toast.error(errorMessage)
    }
    setIsGenerating(false)
  }

  function handleLabelChange(text: string) {
    setLocalLabel(text)

    if (saveLabelTimeoutRef.current) {
      clearTimeout(saveLabelTimeoutRef.current)
    }

    const label = text.trim()
    const savedLabel =
      account && localAddress ? findSavedLabel(account, localAddress) : ''

    saveLabelTimeoutRef.current = setTimeout(() => {
      if (!localAddress || !shouldSaveReceiveLabel(label, savedLabel)) {
        return
      }
      const updatedAccount = setAddrLabel(id, localAddress, label)
      if (updatedAccount?.nostr?.autoSync) {
        const singleLabelData: Label = {
          label,
          ref: localAddress,
          spendable: true,
          type: 'addr'
        }
        sendLabelsToNostr(updatedAccount, singleLabelData)
      }
    }, 1000)
  }

  function handleNFCExport() {
    if (!localFinalAddressQR) {
      return
    }
    setNfcModalVisible(true)
  }

  async function copyToClipboard(text: string) {
    await Clipboard.setStringAsync(text)
    toast.success(t('common.copiedToClipboard'))
  }

  function getFiatAmount(sats: string): string {
    if (!sats || Number.isNaN(Number(sats)) || Number(sats) <= 0) {
      return ''
    }
    const fiatAmount = satsToFiat(
      Number(sats),
      conversionPrice,
      conversionEnabled
    )
    return fiatAmount > 0 ? `≈ ${fiatAmount.toFixed(2)} ${fiatCurrency}` : ''
  }

  function getSatsFromFiat(fiat: string): number | null {
    return getSatsFromFiatAtPrice(fiat, conversionPrice)
  }

  function getSatsFromFiatAtPrice(fiat: string, price: number) {
    if (!fiat || Number.isNaN(Number(fiat)) || Number(fiat) <= 0) {
      return null
    }
    if (!price || price <= 0) {
      return null
    }
    return fiatToSats(Number(fiat), price)
  }

  function repriceFiatAmount(price: number) {
    if (amountMode !== 'fiat' || !localFiatAmount) {
      return
    }
    const sats = getSatsFromFiatAtPrice(localFiatAmount, price)
    setLocalCustomAmount(sats !== null ? sats.toString() : '')
  }

  function handleAddPriceToLabel() {
    const fiatAmount =
      amountMode === 'fiat'
        ? Number(localFiatAmount)
        : satsToFiat(
            Number(localCustomAmount),
            conversionPrice,
            conversionEnabled
          )
    const note = buildPriceLabelNote({
      currency: fiatCurrency,
      date: priceDate ?? new Date(),
      fiatAmount,
      price: conversionPrice
    })
    handleLabelChange(appendLabelNote(localLabel, note))
  }

  function handleOpenPriceDate() {
    const openDate = priceDate ?? new Date()
    if (!isSamePriceDay(openDate, pendingPriceDate)) {
      setPendingPriceDate(openDate)
      setPriceDatePickerKey((key) => key + 1)
    }
    priceDateSheetRef.current?.expand()
  }

  function handleApplyPriceDate() {
    if (pendingPrice.price === undefined) {
      return
    }
    setPriceDate(pendingPriceDate)
    repriceFiatAmount(pendingPrice.price)
    priceDateSheetRef.current?.close()
  }

  function handleUseCurrentPrice() {
    setPriceDate(undefined)
    repriceFiatAmount(btcPrice)
    priceDateSheetRef.current?.close()
  }

  function handleOpenPriceSettings() {
    priceDateSheetRef.current?.close()
    router.navigate(FIAT_DATA_SETTINGS_ROUTE)
  }

  function getSatsDisplay(fiat: string): string {
    const sats = getSatsFromFiat(fiat)
    if (sats === null) {
      return ''
    }
    return `≈ ${sats.toLocaleString()} ${t('bitcoin.sats')}`
  }

  function handleSwitchToFiat() {
    if (!conversionEnabled || !conversionPrice || conversionPrice <= 0) {
      return
    }
    if (localCustomAmount && Number(localCustomAmount) > 0) {
      const fiat = satsToFiat(
        Number(localCustomAmount),
        conversionPrice,
        conversionEnabled
      )
      setLocalFiatAmount(fiat > 0 ? fiat.toFixed(2) : '')
    }
    setAmountMode('fiat')
  }

  function handleSwitchToSats() {
    setLocalCustomAmount(
      resolveFiatModeSats(
        localCustomAmount,
        localFiatAmount ?? '',
        conversionPrice
      )
    )
    setAmountMode('sats')
  }

  function handleFiatAmountChange(text: string) {
    const cleaned = cleanDecimalInput(text)
    setLocalFiatAmount(cleaned)
    const sats = getSatsFromFiat(cleaned)
    setLocalCustomAmount(sats !== null ? sats.toString() : '')
  }

  function handleToggleLabel() {
    setIncludeLabel(!includeLabel)
  }

  function handleToggleBitcoinPrefix() {
    setIncludeBitcoinPrefix(!includeBitcoinPrefix)
  }

  async function handlePasteAmount() {
    const amountSats = parseReceiveAmountSats(await Clipboard.getStringAsync())
    if (amountSats === undefined) {
      toast.error(t('receive.error.invalidAmount'))
      return
    }
    setLocalCustomAmount(String(amountSats))
  }

  async function handlePasteLabel() {
    const text = await Clipboard.getStringAsync()
    if (text) {
      setLocalLabel(text)
      handleLabelChange(text)
    }
  }

  if (!account) {
    return <Redirect href="/" />
  }

  const screenOptions = {
    headerRight: undefined,
    headerTitle() {
      return <SSText uppercase>{account.name}</SSText>
    }
  }

  if (isLoading && hasWalletLoadFailed) {
    return (
      <SSMainLayout>
        <Stack.Screen options={screenOptions} />
        <SSVStack gap="lg" style={styles.walletLoadError}>
          <SSText center color="muted">
            {t('receive.error.walletNotLoaded')}
          </SSText>
          <SSButton
            label={t('common.retry')}
            variant="secondary"
            onPress={reloadWallet}
          />
          <SSButton
            label={t('common.back')}
            variant="ghost"
            onPress={() => router.back()}
          />
        </SSVStack>
      </SSMainLayout>
    )
  }

  const hasAddressPath = Boolean(account.keys[0]?.derivationPath)
  const canGenerateAnother = !wallet || !hasSingleExternalAddress(wallet)
  const addressUsageKey =
    localAddress && isAddressUsed(account.transactions, localAddress)
      ? 'receive.usedBefore'
      : 'receive.neverUsed'

  return (
    <SSMainLayout style={{ paddingTop: 0 }}>
      <Stack.Screen options={screenOptions} />
      <SSScrollView keyboardDismissMode="on-drag">
        <SSVStack itemsCenter gap="lg">
          <SSVStack gap="md" widthFull>
            <SSVStack gap="none" itemsCenter>
              <SSText color="muted" uppercase>
                {t('receive.address')}
              </SSText>
              {isLoading ? (
                <SSText size="3xl" color="muted">
                  ...
                </SSText>
              ) : (
                <SSText size="4xl">{localAddressNumber}</SSText>
              )}
            </SSVStack>
            <SSVStack gap="none" itemsCenter>
              {hasAddressPath && (
                <SSHStack gap="sm">
                  <SSText color="muted" uppercase>
                    {t('receive.path')}
                  </SSText>
                  {isLoading ? (
                    <SSText color="muted">...</SSText>
                  ) : (
                    <SSText>{localAddressPath}</SSText>
                  )}
                </SSHStack>
              )}
              <SSText>{t(addressUsageKey)}</SSText>
            </SSVStack>
            {payjoinCompleted ? (
              <SSVStack itemsCenter gap="md">
                <SSIconSuccess width={159} height={159} variant="outline" />
                <SSText
                  testID="receive-payjoin-completed"
                  size="md"
                  uppercase
                  weight="light"
                  center
                >
                  {t('receive.payjoin.completed.title')}
                </SSText>
                <SSText color="muted" size="sm" center>
                  {t('receive.payjoin.completed.hint')}
                </SSText>
              </SSVStack>
            ) : isLoading ? (
              <SSVStack itemsCenter gap="md">
                <SSHStack gap="xs">
                  <SSText color="muted">
                    {t('receive.findingFreshAddress')}
                  </SSText>
                  <SSEllipsisAnimation size={4} />
                </SSHStack>
              </SSVStack>
            ) : (
              localFinalAddressQR && (
                <SSVStack itemsCenter gap="md">
                  <SSShareableQR
                    ecl={qrEcl}
                    value={localFinalAddressQR}
                    key={localFinalAddressQR}
                    hideShareButton
                  />
                  <SSHStack>
                    {nfcHardwareSupported && (
                      <SSButton
                        label={t('receive.exportViaNFC')}
                        variant="outline"
                        disabled={!localFinalAddressQR}
                        onPress={handleNFCExport}
                      />
                    )}
                  </SSHStack>
                </SSVStack>
              )
            )}
            {!payjoinCompleted && localFinalAddressQR ? (
              <SSVStack gap="sm" itemsCenter widthFull>
                <SSText>Bitcoin URI</SSText>
                <TextInput
                  testID="receive-bitcoin-uri"
                  value={localFinalAddressQR}
                  key={localFinalAddressQR}
                  editable={false}
                  selectTextOnFocus
                  showSoftInputOnFocus={false}
                  multiline
                  scrollEnabled={false}
                  style={styles.uriTextInput}
                />
                <SSButton
                  testID="receive-copy-uri"
                  label={t('common.copy')}
                  variant="secondary"
                  onPress={() => copyToClipboard(localFinalAddressQR)}
                />
                <SSShareButton qrRef={shareCardRef} />
                <SSReceiveShareCard
                  viewRef={shareCardRef}
                  ecl={qrEcl}
                  details={getReceiveShareDetails({
                    amountSats: amountSatsForPayjoin,
                    includeLabel,
                    label: localLabel,
                    uri: localFinalAddressQR
                  })}
                />
                <SSHStack gap="sm" style={styles.uriActionsRow}>
                  <SSButton
                    label={
                      includeBitcoinPrefix
                        ? t('receive.bitcoinPrefix')
                        : t('receive.noPrefix')
                    }
                    variant="outline"
                    style={styles.toggleButton}
                    onPress={handleToggleBitcoinPrefix}
                  />
                  {includeBitcoinPrefix ? (
                    <SSButton
                      label={
                        includeLabel
                          ? t('receive.excludeLabel')
                          : t('receive.includeLabel')
                      }
                      variant="outline"
                      style={styles.toggleButton}
                      onPress={handleToggleLabel}
                    />
                  ) : null}
                  {showPayjoinControls ? (
                    <SSButton
                      testID="receive-payjoin-toggle"
                      label={
                        includePayjoin && payjoinEnabled
                          ? t('receive.payjoin.disable')
                          : t('receive.payjoin.enable')
                      }
                      variant="outline"
                      style={styles.toggleButton}
                      onPress={() => {
                        // Keep pressable when empty so we can toast — `disabled`
                        // swallows taps and feels like a dead control.
                        if (!canContribute) {
                          toast.warning(t('receive.payjoin.emptyWallet'))
                          return
                        }
                        const next = !includePayjoin
                        userSetPayjoinRef.current = true
                        setIncludePayjoin(next)
                      }}
                    />
                  ) : null}
                </SSHStack>
                {showPayjoinControls ? (
                  !canContribute ? (
                    <SSText
                      testID="receive-payjoin-empty-wallet"
                      color="muted"
                      size="sm"
                      center
                    >
                      {t('receive.payjoin.emptyWallet')}
                    </SSText>
                  ) : (
                    <SSVStack gap="xxs" itemsCenter widthFull>
                      {showBelowMinReceiveHint ? (
                        <SSText
                          testID="receive-payjoin-below-min"
                          color="muted"
                          size="sm"
                          center
                        >
                          {t('receive.payjoin.belowMinReceive', {
                            count: PAYJOIN_MIN_RECEIVE_SATS
                          })}
                        </SSText>
                      ) : null}
                      {includePayjoin && payjoinEnabled && isManualPayjoin ? (
                        <SSVStack gap="sm" itemsCenter widthFull>
                          <SSText color="muted" size="sm" center>
                            {t('receive.payjoin.manual.hint')}
                          </SSText>
                          <SSText size="sm" uppercase center>
                            {t('receive.payjoin.manual.importOriginal')}
                          </SSText>
                          <SSPsbtTransport
                            mode="import"
                            testIDPrefix="receive-payjoin-import"
                            disabled={!localAddress}
                            loading={manualBusy}
                            pasteLabel={t('common.paste')}
                            onImport={handleImportManualOriginal}
                          />
                          {manualProposalPsbt ? (
                            <SSVStack gap="sm" itemsCenter widthFull>
                              <SSText size="sm" uppercase center>
                                {t('receive.payjoin.manual.copyProposal')}
                              </SSText>
                              <SSPsbtTransport
                                mode="export"
                                testIDPrefix="receive-payjoin-export"
                                psbtBase64={manualProposalPsbt}
                                disabled={manualBusy}
                                copyLabel={t('common.copy')}
                              />
                            </SSVStack>
                          ) : null}
                        </SSVStack>
                      ) : null}
                      {includePayjoin &&
                      payjoinEnabled &&
                      !isManualPayjoin &&
                      statusLabelKey ? (
                        <SSVStack gap="xxs" itemsCenter widthFull>
                          <SSHStack
                            gap="sm"
                            style={{
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            {payjoinNegotiating ||
                            PAYJOIN_PENDING_STATUS_KEYS.has(statusLabelKey) ? (
                              <SSLoader size={18} />
                            ) : null}
                            <SSText
                              testID="receive-payjoin-status"
                              color="muted"
                              size="sm"
                              center
                            >
                              {t(statusLabelKey)}
                            </SSText>
                          </SSHStack>
                          {account?.passwordProtected ? (
                            <SSText color="muted" size="xs" center>
                              {t('accountPassword.receive.payjoinNote')}
                            </SSText>
                          ) : null}
                          {payjoinHintKey ? (
                            <SSText
                              testID="receive-payjoin-status-hint"
                              color="muted"
                              size="xs"
                              center
                            >
                              {t(payjoinHintKey)}
                            </SSText>
                          ) : null}
                          {payjoinExpiringLabel ? (
                            <SSText
                              testID="receive-payjoin-expiring"
                              color="muted"
                              size="xs"
                              center
                            >
                              {payjoinExpiringLabel}
                            </SSText>
                          ) : null}
                          {addressPayjoinSession?.pjEndpoint ? (
                            <SSText
                              testID="receive-payjoin-poll-url"
                              color="muted"
                              size="xs"
                              center
                            >
                              {addressPayjoinSession.pjEndpoint.split('#')[0]}
                            </SSText>
                          ) : null}
                        </SSVStack>
                      ) : null}
                    </SSVStack>
                  )
                ) : null}
              </SSVStack>
            ) : null}
          </SSVStack>
          {payjoinCompleted ? null : (
            <>
              <SSFormLayout>
                <SSFormLayout.Item>
                  <SSFormLayout.Label
                    label={`${t('receive.customAmount')} (${
                      amountMode === 'sats' ? t('bitcoin.sats') : fiatCurrency
                    })`}
                  />
                  {amountMode === 'sats' ? (
                    <>
                      <SSNumberInput
                        min={0}
                        max={MAX_SUPPLY_SATS}
                        value={localCustomAmount}
                        placeholder={t('receive.placeholder.sats')}
                        align="center"
                        keyboardType="numeric"
                        onChangeText={setLocalCustomAmount}
                        allowDecimal={false}
                        allowValidEmpty
                        alwaysTriggerOnChange
                        style={styles.amountTextInput}
                      />
                      {conversionEnabled && conversionPrice > 0 && (
                        <SSText
                          color="muted"
                          size="sm"
                          center
                          onPress={handleSwitchToFiat}
                          style={styles.switchableAmount}
                        >
                          {localCustomAmount && getFiatAmount(localCustomAmount)
                            ? getFiatAmount(localCustomAmount)
                            : `${t('receive.enterIn')} ${fiatCurrency}`}
                        </SSText>
                      )}
                    </>
                  ) : (
                    <>
                      <TextInput
                        value={localFiatAmount}
                        onChangeText={handleFiatAmountChange}
                        keyboardType="decimal-pad"
                        placeholder={`0.00 ${fiatCurrency}`}
                        placeholderTextColor={Colors.gray[400]}
                        style={[styles.amountTextInput, styles.fiatTextInput]}
                      />
                      <SSText
                        color="muted"
                        size="sm"
                        center
                        onPress={handleSwitchToSats}
                        style={styles.switchableAmount}
                      >
                        {localFiatAmount && getSatsDisplay(localFiatAmount)
                          ? getSatsDisplay(localFiatAmount)
                          : `${t('receive.enterIn')} ${t('bitcoin.sats')}`}
                      </SSText>
                    </>
                  )}
                  {priceDate ? (
                    <SSText color="muted" size="xs" center>
                      {t('receive.priceDate.rateOn', {
                        currency: fiatCurrency,
                        date: formatDate(priceDate),
                        price: formatNumber(conversionPrice)
                      })}
                    </SSText>
                  ) : null}
                  <SSHStack gap="xs">
                    <SSButton
                      label={t('receive.pasteAmount')}
                      variant="subtle"
                      onPress={handlePasteAmount}
                      style={styles.amountActionButton}
                    />
                    <SSButton
                      label={
                        priceDate
                          ? formatDate(priceDate)
                          : t('receive.priceDate.setDate')
                      }
                      variant="subtle"
                      onPress={handleOpenPriceDate}
                      style={styles.amountActionButton}
                    />
                  </SSHStack>
                </SSFormLayout.Item>
                <SSFormLayout.Item>
                  <SSFormLayout.Label label={t('receive.label')} />
                  <SSTextInput
                    onChangeText={handleLabelChange}
                    value={localLabel}
                    placeholder={t('receive.placeholder.label')}
                    multiline
                    numberOfLines={3}
                    style={styles.labelTextInput}
                  />
                  <SSHStack gap="xs">
                    <SSButton
                      label={t('receive.pasteLabel')}
                      variant="subtle"
                      onPress={handlePasteLabel}
                      style={styles.amountActionButton}
                    />
                    {conversionPrice > 0 ? (
                      <SSButton
                        label={t('receive.priceLabel.add')}
                        variant="subtle"
                        onPress={handleAddPriceToLabel}
                        style={styles.amountActionButton}
                      />
                    ) : null}
                  </SSHStack>
                </SSFormLayout.Item>
              </SSFormLayout>
              <SSVStack widthFull>
                <SSVStack gap="sm" itemsCenter>
                  <SSText>{t('receive.address')}</SSText>
                  {isLoading ? (
                    <SSText color="muted">...</SSText>
                  ) : (
                    localAddress && (
                      <SSVStack itemsCenter gap="sm" widthFull>
                        <SSAddressDisplay address={localAddress} />
                        <SSButton
                          label={t('common.copy')}
                          variant="subtle"
                          onPress={() => copyToClipboard(localAddress)}
                        />
                      </SSVStack>
                    )
                  )}
                </SSVStack>
              </SSVStack>
            </>
          )}
          <SSVStack widthFull gap="sm">
            {payjoinCompleted ? (
              <>
                <SSButton
                  testID="receive-payjoin-back-home"
                  label={t('common.backToAccountHome')}
                  variant="secondary"
                  onPress={() => router.back()}
                />
                {canGenerateAnother && (
                  <SSButton
                    label={t('receive.generateAnother')}
                    variant="outline"
                    loading={isGenerating}
                    disabled={isGenerating || isLoading}
                    onPress={generateAnotherAddress}
                  />
                )}
              </>
            ) : (
              <>
                {canGenerateAnother && (
                  <SSButton
                    label={t('receive.generateAnother')}
                    variant="secondary"
                    loading={isGenerating}
                    disabled={isGenerating || isLoading}
                    onPress={generateAnotherAddress}
                  />
                )}
                <SSButton
                  label={t('common.cancel')}
                  variant="ghost"
                  onPress={() => router.back()}
                />
              </>
            )}
          </SSVStack>
        </SSVStack>
      </SSScrollView>
      <SSNFCModal
        visible={nfcModalVisible}
        mode="write"
        dataToWrite={localFinalAddressQR}
        payloadKind="address"
        onClose={() => setNfcModalVisible(false)}
        onContentRead={() => undefined}
      />
      <SSPriceDateSheet
        ref={priceDateSheetRef}
        date={pendingPriceDate}
        pickerKey={priceDatePickerKey}
        currency={fiatCurrency}
        price={pendingPrice.price}
        isLoading={pendingPrice.isLoading}
        isHistoricalEnabled={pendingPrice.isHistoricalEnabled}
        onDateChange={setPendingPriceDate}
        onApply={handleApplyPriceDate}
        onUseCurrentPrice={handleUseCurrentPrice}
        onOpenPriceSettings={handleOpenPriceSettings}
      />
      <SSAccountPasswordPrompt
        error={passwordPrompt.prompt.error}
        locked={passwordPrompt.prompt.locked}
        onCancel={passwordPrompt.cancel}
        onSubmit={passwordPrompt.submit}
        reason={passwordPrompt.prompt.reason}
        submitting={passwordPrompt.prompt.submitting}
        visible={passwordPrompt.prompt.visible}
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  amountActionButton: { flex: 1 },
  amountTextInput: {
    fontSize: 21
  },
  fiatTextInput: {
    backgroundColor: Colors.gray[850],
    borderRadius: 3,
    color: Colors.white,
    fontFamily: Typography.geistRegular,
    height: 58,
    paddingHorizontal: 12,
    textAlign: 'center',
    width: '100%'
  },
  labelTextInput: {
    fontSize: 14,
    height: 'auto',
    letterSpacing: 0.5,
    lineHeight: 22,
    padding: 16,
    paddingBottom: 32,
    textAlign: 'left',
    textAlignVertical: 'top'
  },
  switchableAmount: {
    textDecorationLine: 'underline'
  },
  toggleButton: {
    flex: 1,
    minWidth: 0
  },
  uriActionsRow: {
    alignSelf: 'stretch',
    width: '100%'
  },
  uriTextInput: {
    backgroundColor: Colors.gray[800],
    borderRadius: 4,
    color: Colors.white,
    fontFamily: Typography.geistMonoRegular,
    fontSize: 14,
    letterSpacing: 0.5,
    lineHeight: 18,
    minHeight: 80,
    padding: 8,
    paddingBottom: 32,
    textAlign: 'left',
    width: '100%'
  },
  walletLoadError: {
    flex: 1,
    justifyContent: 'center'
  }
})
