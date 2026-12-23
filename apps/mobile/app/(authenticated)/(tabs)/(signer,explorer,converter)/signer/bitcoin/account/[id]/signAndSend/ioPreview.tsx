import type BottomSheet from '@gorhom/bottom-sheet'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { LinearGradient } from 'expo-linear-gradient'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useIsFocused } from 'expo-router/react-navigation'
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState
} from 'react'
import { StyleSheet, View } from 'react-native'
import type { LayoutChangeEvent, TextInputInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { SSIconChevronLeft, SSIconChevronRight } from '@/components/icons'
import SSAddressDisplay from '@/components/SSAddressDisplay'
import SSAmountInput from '@/components/SSAmountInput'
import SSBlockFeePriceRow from '@/components/SSBlockFeePriceRow'
import SSBottomSheet from '@/components/SSBottomSheet'
import SSBrantaLookupModal from '@/components/SSBrantaLookupModal'
import SSBrantaLookupNotice from '@/components/SSBrantaLookupNotice'
import SSBrantaPayee from '@/components/SSBrantaPayee'
import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSCurrentTransactionChart from '@/components/SSCurrentTransactionChart'
import SSDustWarningBanner from '@/components/SSDustWarningBanner'
import SSFeeInput from '@/components/SSFeeInput'
import SSFeeRateChart from '@/components/SSFeeRateChart'
import type { SSFeeRateChartProps } from '@/components/SSFeeRateChart'
import SSFeeReplacementFlags from '@/components/SSFeeReplacementFlags'
import SSManualFetchButton from '@/components/SSManualFetchButton'
import SSModal from '@/components/SSModal'
import SSMultipleSankeyDiagram from '@/components/SSMultipleSankeyDiagram'
import SSOrphanedInputsBanner from '@/components/SSOrphanedInputsBanner'
import SSPressable from '@/components/SSPressable'
import SSRadioButton from '@/components/SSRadioButton'
import SSSendSyncWarningModal from '@/components/SSSendSyncWarningModal'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { DUST_LIMIT } from '@/constants/btc'
import {
  IO_PREVIEW_BOTTOM_GRADIENT_COLORS,
  IO_PREVIEW_BOTTOM_GRADIENT_EXTEND_PX,
  IO_PREVIEW_BOTTOM_GRADIENT_LOCATIONS,
  IO_PREVIEW_UNDERFUNDED_WARNING_MARGIN_TOP_PX
} from '@/constants/ioPreviewLayout'
import useAccountSendSyncCheck from '@/hooks/useAccountSendSyncCheck'
import { useArkBoardFundingIntent } from '@/hooks/useArkBoardFundingIntent'
import { useAutoConnection } from '@/hooks/useAutoConnection'
import { useBrantaPayeeLookup } from '@/hooks/useBrantaPayeeLookup'
import { useClipboardPaste } from '@/hooks/useClipboardPaste'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import useGetAccountWallet from '@/hooks/useGetAccountWallet'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import { useNetworkInfo } from '@/hooks/useNetworkInfo'
import { usePayjoinInvoice } from '@/hooks/usePayjoinInvoice'
import { useSignAndSendAccount } from '@/hooks/useSignAndSendAccount'
import { useTransactionFeeWarnings } from '@/hooks/useTransactionFeeWarnings'
import { useUriAutoSelectUtxos } from '@/hooks/useUriAutoSelectUtxos'
import SSHStack from '@/layouts/SSHStack'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { useSettingsStore } from '@/store/settings'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { Colors, Layout, Typography } from '@/styles'
import { warning } from '@/styles/colors'
import type {
  AutoSelectUtxosAlgorithm,
  LoadingAutoSelectUtxosAlgorithm
} from '@/types/models/AutoSelectUtxos'
import type { MempoolStatistics } from '@/types/models/Blockchain'
import type { Utxo } from '@/types/models/Utxo'
import type { IoPreviewSearchParams } from '@/types/navigation/searchParams'
import { shouldWarnBeforeSend } from '@/utils/account'
import {
  autoSelectUtxosDescriptionKey,
  autoSelectUtxosTitleKey,
  bitcoinAmountBtcToSats,
  rememberUserSelection,
  resolveUriAutoSelectAlgorithm,
  shouldApplyUtxoSelection,
  shouldAutoSelectUtxosFromBitcoinUri,
  shouldAutoSelectUtxosFromParsedAmount
} from '@/utils/autoSelectUtxos'
import { parseBitcoinPaymentUri } from '@/utils/bip321'
import { matchAddressNetwork } from '@/utils/bitcoin'
import { detectContentByContext } from '@/utils/contentDetector'
import type { DetectedContent } from '@/utils/contentDetector'
import { processContentForOutput } from '@/utils/contentProcessor'
import { spendsUnconfirmedParent } from '@/utils/feeReplacement'
import {
  estimateTargetBlocks,
  getFeeRateInputMax,
  getFeeRateSliderMax,
  getUsableFeeRate,
  shouldHighlightElevatedFeeRate
} from '@/utils/feeWarnings'
import { satsToFiat } from '@/utils/fiat'
import { formatNumber, formatTxId } from '@/utils/format'
import {
  ensureBitcoinPrefix,
  parseUriParameters,
  stripBitcoinPrefix
} from '@/utils/parse'
import type { ParsedUriParams } from '@/utils/parse'
import { hasPayjoinParam } from '@/utils/payjoinUri'
import { canQuickCheck } from '@/utils/quickCheck'
import {
  buildOutpointLabelsByRef,
  buildTxLabelsById
} from '@/utils/sankeyInputLabel'
import {
  buildSingleTxChartOutputs,
  buildStonewallMaterializationPlan,
  buildStonewallPreviewOutputs,
  CHART_REMAINING_BALANCE_LOCAL_ID,
  getEphemeralChangeOutputLocalIds,
  getStonewallPaymentContext,
  isStonewallManagedOutput,
  isStonewallPreviewLocalId
} from '@/utils/stonewall'
import { lastSyncedLabel, syncProgressLabel } from '@/utils/syncLabels'
import { time } from '@/utils/time'
import {
  estimateTransactionSize,
  getMultisigSpendPolicy
} from '@/utils/transaction'
import {
  getCommittedTransactionOutputSats,
  getFundingMinerFeeSats,
  getProjectedMinerFeeSats,
  getTransactionRemainingBalance,
  isTransactionUnderfunded,
  shouldDeferUnderfundedWarning
} from '@/utils/transactionFunding'
import { getUnusedInternalAddresses } from '@/utils/unusedInternalAddresses'
import {
  filterUtxosByExcludedOutpoints,
  getOrphanedInputs,
  getUtxoOutpoint,
  selectEfficientUtxos,
  selectStonewallUtxos,
  splitStonewallOutputValues,
  sumUtxoValues
} from '@/utils/utxo'
import { applyUtxoDenylist } from '@/utils/utxoList'

function removeEphemeralChangeOutputs(changeAddresses: (string | undefined)[]) {
  const { outputs, removeOutput } = useTransactionBuilderStore.getState()
  for (const localId of getEphemeralChangeOutputLocalIds(
    outputs,
    changeAddresses
  )) {
    removeOutput(localId)
  }
}

export default function IOPreview() {
  const {
    btcPrice,
    currencyUnit,
    fiatCurrency,
    fiatEnabled,
    privacyMode,
    useZeroPadding
  } = useDisplayPreferences()
  const router = useRouter()
  const { id, autoSelectFromUri, dustWarning } =
    useLocalSearchParams<IoPreviewSearchParams>()
  const isFocused = useIsFocused()
  const insets = useSafeAreaInsets()

  const account = useSignAndSendAccount(id)
  const defaultAutoSelectUtxos = useSettingsStore(
    (state) => state.defaultAutoSelectUtxos
  )
  const zeroPadding = useZeroPadding || currencyUnit === 'btc'
  const [
    inputs,
    addInput,
    removeInput,
    removeOrphanedInputs,
    outputs,
    getInputs,
    feeRate,
    rbf,
    addOutput,
    updateOutput,
    removeOutput,
    setFeeRate,
    setFee,
    clearPsbt,
    clearTransaction,
    selectedAutoSelectUtxos,
    setSelectedAutoSelectUtxos,
    stonewallPreview,
    setStonewallPreview,
    clearStonewallPreview,
    payjoinUri,
    setPayjoinUri
  ] = useTransactionBuilderStore(
    useShallow((state) => [
      state.inputs,
      state.addInput,
      state.removeInput,
      state.removeOrphanedInputs,
      state.outputs,
      state.getInputs,
      state.feeRate,
      state.rbf,
      state.addOutput,
      state.updateOutput,
      state.removeOutput,
      state.setFeeRate,
      state.setFee,
      state.clearPsbt,
      state.clearTransaction,
      state.selectedAutoSelectUtxos,
      state.setSelectedAutoSelectUtxos,
      state.stonewallPreview,
      state.setStonewallPreview,
      state.clearStonewallPreview,
      state.payjoinUri,
      state.setPayjoinUri
    ])
  )

  const { keyCount, keys, keysRequired, policyType } = account
  // Kept stable through sync progress updates, which replace the account:
  // the fee sizes and the draft write below depend on it.
  const multisig = useMemo(
    () => getMultisigSpendPolicy({ keyCount, keys, keysRequired, policyType }),
    [keyCount, keys, keysRequired, policyType]
  )
  const mempoolOracle = useMempoolOracle(account?.network || 'bitcoin')
  const wallet = useGetAccountWallet(id)
  const { changeAddress, secondChangeAddress, decoyAddress } =
    getUnusedInternalAddresses(account, wallet)
  const stonewallChangeValues = stonewallPreview.changeValues
  const stonewallFakeMixValues = stonewallPreview.fakeMixValues
  const stonewallFee = stonewallPreview.fee
  const stonewallLabelOverrides = stonewallPreview.labelOverrides
  const excludedUtxoOutpoints = new Set(stonewallPreview.excludedUtxoOutpoints)
  const [removeInputModalVisible, setRemoveInputModalVisible] = useState(false)
  const [inputToRemove, setInputToRemove] = useState<Utxo | null>(null)

  // Only strip on focus — watching outputs races with materialize on continue.
  useFocusEffect(
    useCallback(() => {
      removeEphemeralChangeOutputs([
        changeAddress,
        secondChangeAddress,
        decoyAddress
      ])
    }, [changeAddress, secondChangeAddress, decoyAddress])
  )

  const {
    blockHeight,
    blockHeightSource,
    isFetchingNetworkInfo,
    nextBlockFee,
    refetchNetworkInfo
  } = useNetworkInfo()
  const isAccountAutoConnection = useAutoConnection(account.network)

  const [loadHistory, setLoadHistory] = useState(false)
  const [cameraModalVisible, setCameraModalVisible] = useState(false)
  const [topGradientHeight, setTopGradientHeight] = useState(0)

  const [previousUserSelectedUtxos, setPreviousUserSelectedUtxos] =
    useState<Utxo[]>()
  const [localFeeRate, setLocalFeeRate] = useState(feeRate)
  const [syncedFeeRate, setSyncedFeeRate] = useState(feeRate)
  if (feeRate !== syncedFeeRate) {
    setSyncedFeeRate(feeRate)
    setLocalFeeRate(feeRate)
  }
  const [feeRateDraft, setFeeRateDraft] = useState<number>()
  const sheetFeeRate = feeRateDraft ?? localFeeRate
  const [outputsCount, setOutputsCount] = useState(0)
  const [addOutputModalVisible, setAddOutputModalVisible] = useState(false)
  const [loadingOptimizeAlgorithm, setLoadingOptimizeAlgorithm] =
    useState<LoadingAutoSelectUtxosAlgorithm>(false)

  // Each input added or removed marks the selection as the user's, so the
  // method that picked them is set after.
  function setAccountUtxos(utxos: Utxo[], selection: AutoSelectUtxosAlgorithm) {
    for (const utxo of account.utxos) {
      removeInput(utxo)
    }

    for (const utxo of utxos) {
      addInput(utxo)
    }
    setSelectedAutoSelectUtxos(selection)
  }

  function applyStonewallSelection(
    excluded: Set<string>,
    nextOutputs = outputs
  ): boolean {
    if (!decoyAddress) {
      toast.error(t('transaction.error.ChangeAddressNotAvailable'))
      return false
    }

    const {
      changeScriptType,
      effectiveFeeRate,
      paymentOutputs,
      recipientScriptType,
      userPaymentAmount
    } = getStonewallPaymentContext({
      accountAddresses: account.addresses,
      accountScriptVersion: account.keys[0]?.scriptVersion,
      decoyAddress,
      localFeeRate,
      nextBlockFee: useBlockchainStore.getState().nextBlockFee,
      outputs: nextOutputs
    })

    const selectableUtxos = applyUtxoDenylist(
      account.utxos,
      account.excludedUtxoOutpoints ?? []
    )
    const pool = filterUtxosByExcludedOutpoints(selectableUtxos, excluded)

    const stonewallResult = selectStonewallUtxos(
      pool,
      userPaymentAmount,
      effectiveFeeRate,
      {
        addresses: account.addresses,
        changeScriptType,
        multisig,
        outputs: paymentOutputs,
        recipientScriptType
      }
    )

    if (stonewallResult.error) {
      toast.error(stonewallResult.error)
      return false
    }

    const { changeValues, fakeMixValues } = splitStonewallOutputValues(
      stonewallResult.outputs
    )

    setAccountUtxos(stonewallResult.inputs, 'privacy')
    setStonewallPreview({
      changeValues,
      excludedUtxoOutpoints: [...excluded],
      fakeMixValues,
      fee: stonewallResult.fee
    })
    setFee(stonewallResult.fee)

    if (effectiveFeeRate !== localFeeRate) {
      setLocalFeeRate(effectiveFeeRate)
      setFeeRate(effectiveFeeRate)
    }

    return true
  }

  function handleOnChangeUtxoSelection(
    type: AutoSelectUtxosAlgorithm
  ): boolean {
    if (!shouldApplyUtxoSelection(type, selectedAutoSelectUtxos)) {
      return true
    }

    if (outputs.length === 0 && (type === 'privacy' || type === 'efficiency')) {
      toast.error(
        t('transaction.build.errors.noOutputSelected.autoUtxoSelection')
      )
      return false
    }

    // Leaving privacy mode: drop the decoy output it added before reselecting.
    if (selectedAutoSelectUtxos === 'privacy' && type !== 'privacy') {
      const decoyOutput = outputs.find((output) => output.to === decoyAddress)
      if (decoyOutput) {
        removeOutput(decoyOutput.localId)
      }
      clearStonewallPreview()
    }

    const { effectiveFeeRate, userPaymentAmount } = getStonewallPaymentContext({
      accountAddresses: account.addresses,
      accountScriptVersion: account.keys[0]?.scriptVersion,
      decoyAddress,
      localFeeRate,
      nextBlockFee: useBlockchainStore.getState().nextBlockFee,
      outputs
    })

    let selectionSucceeded = true

    setPreviousUserSelectedUtxos(
      rememberUserSelection(
        selectedAutoSelectUtxos,
        getInputs(),
        previousUserSelectedUtxos
      )
    )

    switch (type) {
      case 'user': {
        if (previousUserSelectedUtxos) {
          setAccountUtxos(previousUserSelectedUtxos, 'user')
        } else {
          router.back()
          return false
        }

        break
      }
      case 'privacy': {
        setLoadingOptimizeAlgorithm('privacy')

        if (!decoyAddress) {
          toast.error(t('transaction.error.ChangeAddressNotAvailable'))
          selectionSucceeded = false
          break
        }

        selectionSucceeded = applyStonewallSelection(new Set())

        break
      }
      case 'efficiency': {
        setLoadingOptimizeAlgorithm('efficiency')

        const selectableUtxos = applyUtxoDenylist(
          account.utxos,
          account.excludedUtxoOutpoints ?? []
        )

        const feeFn = (inputCount: number, hasChange: boolean) => {
          const mockInputs = selectableUtxos.slice(0, inputCount)
          const { vsize } = estimateTransactionSize(mockInputs, outputs, {
            hasChange,
            multisig
          })
          return Math.round(effectiveFeeRate * vsize)
        }

        const optimizationResult = selectEfficientUtxos(
          selectableUtxos,
          userPaymentAmount,
          effectiveFeeRate,
          { feeFn, multisig }
        )

        if (optimizationResult.error) {
          toast.error(optimizationResult.error)
          selectionSucceeded = false
          break
        }

        setAccountUtxos(optimizationResult.inputs, 'efficiency')

        if (effectiveFeeRate !== localFeeRate) {
          setLocalFeeRate(effectiveFeeRate)
          setFeeRate(effectiveFeeRate)
        }

        break
      }
      default: {
        break
      }
    }

    setLoadingOptimizeAlgorithm(false)
    return selectionSucceeded
  }

  const arkBoardIntent = useArkBoardFundingIntent(outputs)
  const uriAutoSelectAlgorithm = resolveUriAutoSelectAlgorithm({
    defaultAlgorithm: defaultAutoSelectUtxos,
    isArkBoardFunding: arkBoardIntent !== undefined,
    isPayjoin: Boolean(payjoinUri && hasPayjoinParam(payjoinUri))
  })

  const { markUriAutoSelectPending, uriAutoSelectPending } =
    useUriAutoSelectUtxos({
      autoSelectFromUri,
      decoyAddress,
      defaultAlgorithm: uriAutoSelectAlgorithm,
      nextBlockFee,
      onApplyAlgorithm: handleOnChangeUtxoSelection,
      outputsLength: outputs.length
    })

  const optionsBottomSheetRef = useRef<BottomSheet>(null)
  const outputLabelInputRef = useRef<TextInputInstance>(null)
  const changeFeeBottomSheetRef = useRef<BottomSheet>(null)
  const payjoinDataBottomSheetRef = useRef<BottomSheet>(null)
  const { payjoinExpiryLabel, payjoinInvoice } = usePayjoinInvoice()

  function handleOpenPayjoinData() {
    payjoinDataBottomSheetRef.current?.expand()
  }

  async function handleCopyPayjoinUri() {
    if (!payjoinInvoice?.uri) {
      return
    }
    await Clipboard.setStringAsync(payjoinInvoice.uri)
    toast.success(t('common.copiedToClipboard'))
  }

  const utxosTotalValue = useMemo(
    () => sumUtxoValues(account.utxos),
    [account.utxos]
  )
  const utxosSelectedValue = sumUtxoValues([...inputs.values()])

  const baseTransactionSize = useMemo(() => {
    const { size, vsize } = estimateTransactionSize(
      [...inputs.values()],
      outputs,
      { multisig }
    )
    return { size, vsize }
  }, [inputs, outputs, multisig])

  const baseMinerFee = useMemo(
    () => Math.round(localFeeRate * baseTransactionSize.vsize),
    [localFeeRate, baseTransactionSize.vsize]
  )

  const totalOutputValue = useMemo(
    () => outputs.reduce((sum, output) => sum + output.amount, 0),
    [outputs]
  )
  const hasChange = utxosSelectedValue > totalOutputValue + baseMinerFee

  const orphanedInputs = getOrphanedInputs(inputs.values(), account.utxos)
  const hasOrphanedInputs = orphanedInputs.length > 0
  const spendsUnconfirmedInput = spendsUnconfirmedParent(
    [...inputs.values()],
    account.transactions
  )

  const [currentOutputLocalId, setCurrentOutputLocalId] = useState<string>()
  const [currentOutputNumber, setCurrentOutputNumber] = useState(1)
  const [outputTo, setOutputTo] = useState('')
  const [outputAmount, setOutputAmount] = useState(DUST_LIMIT)
  const [originalOutputAmount, setOriginalOutputAmount] = useState(0)
  const [outputLabel, setOutputLabel] = useState('')
  const {
    adopt: adoptBrantaPayee,
    lookup: lookupBrantaPayeeForOutput,
    mode: brantaLookupMode,
    notice: brantaNotice,
    payee: brantaPayee,
    settled: settledBrantaPayee,
    verifyLatest: verifyBrantaDestination
  } = useBrantaPayeeLookup()
  const addingOutputRef = useRef(false)
  const [savingOutput, setSavingOutput] = useState(false)
  const [dustErrorOverride, setDustErrorOverride] = useState(
    dustWarning ? t('transaction.error.dustOutputBelowLimit') : ''
  )
  const [dustChangeModalVisible, setDustChangeModalVisible] = useState(false)
  const [pendingDustAmount, setPendingDustAmount] = useState(0)
  const [syncWarningVisible, setSyncWarningVisible] = useState(false)
  // Bumped when the warning closes, so a check finishing afterwards doesn't
  // navigate again.
  const syncWarningAttemptRef = useRef(0)
  const { checkAccount, isChecking } = useAccountSendSyncCheck(id)

  const dustErrorMessage = dustErrorOverride

  const remainingSats = useMemo(
    () =>
      utxosSelectedValue -
      outputs.reduce((acc, output) => acc + output.amount, 0),
    [utxosSelectedValue, outputs]
  )

  function applyParsedOutput(parsed: ParsedUriParams, rawUri?: string) {
    setOutputTo(parsed.address)
    if (parsed.amount !== undefined && parsed.amount > 0) {
      const amountInSats = bitcoinAmountBtcToSats(parsed.amount)
      if (amountInSats > 0 && amountInSats < DUST_LIMIT) {
        setDustErrorOverride(t('transaction.error.dustOutputBelowLimit'))
        setOutputAmount(amountInSats)
      } else {
        setDustErrorOverride('')
        setOutputAmount(amountInSats)
      }
    }
    if (parsed.label !== undefined) {
      setOutputLabel(parsed.label)
    }

    const uriForPayjoin =
      rawUri ??
      (parsed.pj
        ? `bitcoin:${parsed.address}?${parsed.amount ? `amount=${parsed.amount}&` : ''}${parsed.pjos !== undefined ? `pjos=${parsed.pjos}&` : ''}pj=${parsed.pj}`
        : undefined)
    const isPayjoin = !!(uriForPayjoin && hasPayjoinParam(uriForPayjoin))
    if (isPayjoin && uriForPayjoin) {
      setPayjoinUri(ensureBitcoinPrefix(uriForPayjoin))
      toast.success(t('transaction.build.payjoin.uriDetected'))
    } else {
      setPayjoinUri(undefined)
    }

    // Payjoin still needs fee-aware efficiency selection (forced via
    // uriAutoSelectAlgorithm). Non-payjoin uses the settings default.
    if (shouldAutoSelectUtxosFromParsedAmount(parsed.amount)) {
      markUriAutoSelectPending()
    }
  }

  function tryParseUriWithValidation(content: string): ParsedUriParams | null {
    const parsed = parseUriParameters(content)
    if (!parsed) {
      return null
    }

    const detectedContent = detectContentByContext(parsed.address, 'bitcoin')
    if (!detectedContent.isValid) {
      return null
    }

    return parsed
  }

  function handlePasteFromClipboard(content: string) {
    if (addingOutputRef.current) {
      return
    }
    const trimmedContent = content.trim()
    void lookupBrantaPayeeForOutput(trimmedContent)

    const bip21Result = parseBitcoinPaymentUri(trimmedContent)
    if (bip21Result) {
      applyParsedOutput(bip21Result, trimmedContent)
      return
    }

    const processedContent = stripBitcoinPrefix(trimmedContent)
    const uriResult = tryParseUriWithValidation(processedContent)
    if (uriResult && uriResult.amount !== undefined) {
      applyParsedOutput(uriResult, trimmedContent)
      return
    }

    const detectedContent = detectContentByContext(processedContent, 'bitcoin')
    if (detectedContent.isValid) {
      const { ok, payjoin } = processContentForOutput(detectedContent, {
        onError: () => setOutputTo(processedContent),
        onWarning: () => undefined,
        remainingSats,
        setOutputAmount,
        setOutputLabel,
        setOutputTo,
        setPayjoinUri
      })
      if (ok && payjoin) {
        toast.success(t('transaction.build.payjoin.uriDetected'))
      }
      if (
        ok &&
        detectedContent.type === 'bitcoin_uri' &&
        shouldAutoSelectUtxosFromBitcoinUri(trimmedContent)
      ) {
        markUriAutoSelectPending()
      }
      if (ok) {
        return
      }
    }

    setOutputTo(processedContent)
  }

  const { pasteFromClipboard } = useClipboardPaste({
    onPaste: (content) => {
      if (addingOutputRef.current) {
        return
      }
      try {
        handlePasteFromClipboard(content)
      } catch {
        setOutputTo(stripBitcoinPrefix(content.trim()))
      }
    }
  })

  const transactionSize = useMemo(() => {
    const { size, vsize } = estimateTransactionSize(
      [...inputs.values()],
      outputs,
      { hasChange, multisig }
    )
    return { size, vsize }
  }, [inputs, outputs, hasChange, multisig])

  const minerFee = useMemo(
    () => Math.round(localFeeRate * transactionSize.vsize),
    [localFeeRate, transactionSize.vsize]
  )

  const stonewallPaymentContext = getStonewallPaymentContext({
    accountAddresses: account.addresses,
    accountScriptVersion: account.keys[0]?.scriptVersion,
    decoyAddress,
    localFeeRate,
    nextBlockFee,
    outputs
  })

  const stonewallPreviewOutputs =
    selectedAutoSelectUtxos === 'privacy' &&
    stonewallFee !== null &&
    decoyAddress
      ? buildStonewallPreviewOutputs({
          changeAddress,
          changeValues: stonewallChangeValues,
          decoyAddress,
          fakeMixLabel: stonewallPaymentContext.paymentLabel,
          fakeMixValues: stonewallFakeMixValues,
          fee: stonewallFee,
          labelOverrides: stonewallLabelOverrides,
          secondChangeAddress
        })
      : []

  const stonewallOutputsMaterialized = outputs.some(
    (output) => output.kind === 'fakeMix' || output.kind === 'change'
  )
  const chartStonewallPreviewOutputs = stonewallOutputsMaterialized
    ? []
    : stonewallPreviewOutputs

  const committedOutputSats = getCommittedTransactionOutputSats(
    totalOutputValue,
    chartStonewallPreviewOutputs.map((output) => output.amount)
  )

  const fundingOutputsForSize = [...outputs, ...chartStonewallPreviewOutputs]

  const projectedMinerFee = getProjectedMinerFeeSats({
    committedOutputSats,
    feeRate: localFeeRate,
    fundingOutputs: fundingOutputsForSize,
    inputs: [...inputs.values()],
    multisig,
    totalInputSats: utxosSelectedValue
  })

  const fundingMinerFee = getFundingMinerFeeSats({
    projectedMinerFeeSats: projectedMinerFee,
    stonewallMinerFeeSats:
      selectedAutoSelectUtxos === 'privacy' ? stonewallFee : null
  })

  const deferUnderfundedWarning =
    shouldDeferUnderfundedWarning({
      defaultAutoSelectAlgorithm: uriAutoSelectAlgorithm,
      inputsCount: inputs.size,
      isAutoSelectPending: uriAutoSelectPending,
      isSelectingUtxos: loadingOptimizeAlgorithm !== false,
      outputsCount: outputs.length,
      selectedAlgorithm: selectedAutoSelectUtxos
    }) ||
    (selectedAutoSelectUtxos === 'privacy' && stonewallFee === null)

  const elevatedFeeRateHighlight = shouldHighlightElevatedFeeRate({
    deferWarning: deferUnderfundedWarning,
    feeRate: localFeeRate,
    fundingMinerFeeSats: fundingMinerFee,
    inputsCount: inputs.size,
    nextBlockFee,
    totalInputSats: utxosSelectedValue
  })

  const feeRateSliderMax = getFeeRateSliderMax(nextBlockFee)
  const feeRateInputMax = getFeeRateInputMax(nextBlockFee)
  const estimatedTargetBlocks = estimateTargetBlocks(sheetFeeRate, nextBlockFee)

  const [selectedPeriod] = useState<SSFeeRateChartProps['timeRange']>('2hours')

  const {
    data: mempoolStatistics,
    isError: mempoolStatisticsFailed,
    isFetching: isFetchingMempoolStatistics,
    refetch: refetchMempoolStatistics
  } = useQuery<MempoolStatistics[]>({
    enabled: isAccountAutoConnection && isFocused,
    queryFn: () =>
      mempoolOracle.getMempoolStatistics(
        selectedPeriod === '2hours'
          ? '2h'
          : selectedPeriod === 'day'
            ? '24h'
            : '1w'
      ),
    queryKey: ['statistics', selectedPeriod],
    staleTime: time.minutes(5)
  })

  async function fetchFeeData() {
    await Promise.all([refetchNetworkInfo(), refetchMempoolStatistics()])
  }

  const remainingBalance = getTransactionRemainingBalance(
    utxosSelectedValue,
    committedOutputSats,
    fundingMinerFee
  )

  const isUnderfunded =
    !deferUnderfundedWarning &&
    isTransactionUnderfunded(
      utxosSelectedValue,
      committedOutputSats,
      fundingMinerFee
    )

  const singleTxOutputs = buildSingleTxChartOutputs({
    changeAddress,
    outputs,
    previewOutputs: chartStonewallPreviewOutputs,
    remainingBalance
  })

  useTransactionFeeWarnings({
    deferWarning: deferUnderfundedWarning,
    feeRate: localFeeRate,
    fundingMinerFee,
    inputsCount: inputs.size,
    isFocused,
    nextBlockFee,
    totalInputSats: utxosSelectedValue
  })

  // The selection from a payment link runs in the same commit that adds its
  // output, so the inputs seen here are still the old ones.
  const isAutoSelectRunning =
    uriAutoSelectPending && getUsableFeeRate(nextBlockFee) !== null

  useEffect(() => {
    if (deferUnderfundedWarning || isAutoSelectRunning || !isUnderfunded) {
      return
    }

    toast.error(t('transaction.error.insufficientInputs'))
  }, [deferUnderfundedWarning, isAutoSelectRunning, isUnderfunded])

  const raiseZeroFeeRateOnMount = useEffectEvent(() => {
    if (feeRate === 0) {
      setFeeRate(1)
    }
  })

  useEffect(() => {
    raiseZeroFeeRateOnMount()
  }, [])

  // Once: if builder fee is still the default (<=1), match useNetworkInfo nextBlockFee.
  const hasHydratedRecommendedFeeRate = useRef(false)
  useEffect(() => {
    hasHydratedRecommendedFeeRate.current = false
  }, [id])

  useEffect(() => {
    if (hasHydratedRecommendedFeeRate.current) {
      return
    }
    const recommendedFeeRate = getUsableFeeRate(nextBlockFee)
    if (recommendedFeeRate === null) {
      return
    }
    if (feeRate > 1) {
      hasHydratedRecommendedFeeRate.current = true
      return
    }
    setFeeRate(recommendedFeeRate)
    hasHydratedRecommendedFeeRate.current = true
  }, [feeRate, nextBlockFee, setFeeRate])

  useEffect(() => {
    if (selectedAutoSelectUtxos === 'privacy') {
      return
    }
    setFee(Math.round(localFeeRate * transactionSize.vsize))
  }, [localFeeRate, transactionSize, selectedAutoSelectUtxos, setFee])

  function handleContentScanned(content: DetectedContent) {
    if (addingOutputRef.current) {
      return
    }
    if (!content.isValid) {
      toast.error(t('camera.error.invalidContent'))
      return
    }

    // Same Payjoin-aware path as paste (raw keeps bitcoin: + pj=).
    const raw = content.raw.trim() || content.cleaned.trim()
    handlePasteFromClipboard(raw)
    setCameraModalVisible(false)
  }

  function resetLocalOutput() {
    setCurrentOutputLocalId(undefined)
    setCurrentOutputNumber(outputs.length + 1)
    setOutputTo('')
    setOutputAmount(DUST_LIMIT)
    setOriginalOutputAmount(0)
    setOutputLabel('')
    adoptBrantaPayee(null)
  }

  function handleOnPressAddOutput() {
    resetLocalOutput()
    setOutputAmount(DUST_LIMIT)
    setAddOutputModalVisible(true)
  }

  async function handleAddOutput() {
    if (outputAmount > 0 && outputAmount < DUST_LIMIT) {
      toast.error(t('transaction.error.dustOutputBelowLimit'))
      return
    }

    const recipientAddress = stripBitcoinPrefix(outputTo).trim()
    const recipientMatch = matchAddressNetwork(
      recipientAddress,
      account.network
    )
    if (recipientMatch !== 'match') {
      toast.error(
        recipientMatch === 'otherNetwork'
          ? t('transaction.error.recipientOtherNetwork')
          : t('transaction.error.recipientInvalid')
      )
      return
    }

    if (isStonewallPreviewLocalId(currentOutputLocalId)) {
      if (!currentOutputLocalId || !outputLabel.trim()) {
        return
      }
      setStonewallPreview({
        labelOverrides: {
          ...stonewallLabelOverrides,
          [currentOutputLocalId]: outputLabel
        }
      })
      setAddOutputModalVisible(false)
      resetLocalOutput()
      return
    }

    const outputIndex = outputs.findIndex(
      (output) => output.localId === currentOutputLocalId
    )
    const existing = outputIndex === -1 ? undefined : outputs[outputIndex]

    if (isStonewallManagedOutput(existing) && existing) {
      updateOutput(existing.localId, { ...existing, label: outputLabel })
      setOutputsCount((prev: number) => prev + 1)
      setAddOutputModalVisible(false)
      resetLocalOutput()
      return
    }

    if (addingOutputRef.current) {
      return
    }
    addingOutputRef.current = true
    setSavingOutput(true)
    const resolvedPayee = await settledBrantaPayee()
    addingOutputRef.current = false
    setSavingOutput(false)

    const output = {
      amount: outputAmount,
      branta: resolvedPayee ?? undefined,
      kind: existing?.kind,
      label: outputLabel,
      to: recipientAddress
    }

    if (outputIndex === -1) {
      addOutput(output)
    } else {
      updateOutput(outputs[outputIndex].localId, output)
    }

    if (
      selectedAutoSelectUtxos === 'privacy' &&
      existing?.amount !== output.amount &&
      !applyStonewallSelection(
        excludedUtxoOutpoints,
        useTransactionBuilderStore.getState().outputs
      )
    ) {
      clearStonewallPreview()
    }

    setOutputsCount((prev: number) => prev + 1)
    setAddOutputModalVisible(false)
    resetLocalOutput()
  }

  function handleRemoveOutput() {
    if (addingOutputRef.current) {
      return
    }
    if (!currentOutputLocalId) {
      return
    }
    if (isStonewallPreviewLocalId(currentOutputLocalId)) {
      return
    }
    const existing = outputs.find(
      (output) => output.localId === currentOutputLocalId
    )
    if (isStonewallManagedOutput(existing)) {
      return
    }
    removeOutput(currentOutputLocalId)
    setAddOutputModalVisible(false)
    resetLocalOutput()
  }

  // The Stonewall fee is computed from localFeeRate, so privacy mode previews
  // the typed rate live. Otherwise the rate stays in the sheet until Set fee.
  function handleFeeRateChange(value: number) {
    if (selectedAutoSelectUtxos === 'privacy') {
      setLocalFeeRate(value)
      return
    }
    setFeeRateDraft(value)
  }

  function discardFeeRateEdit() {
    setFeeRateDraft(undefined)
    setLocalFeeRate(feeRate)
  }

  function openFeeSheet() {
    discardFeeRateEdit()
    changeFeeBottomSheetRef.current?.expand()
  }

  function handleCancelFeeRate() {
    discardFeeRateEdit()
    changeFeeBottomSheetRef.current?.close()
  }

  function handleSetFeeRate() {
    setFeeRateDraft(undefined)
    setFeeRate(sheetFeeRate)

    if (
      selectedAutoSelectUtxos === 'privacy' &&
      stonewallFee !== null &&
      !applyStonewallSelection(excludedUtxoOutpoints)
    ) {
      return
    }

    changeFeeBottomSheetRef.current?.close()
  }

  function materializeStonewallOutputs(): boolean {
    const plan = buildStonewallMaterializationPlan({
      changeAddress,
      changeValues: stonewallChangeValues,
      decoyAddress,
      fakeMixLabel: stonewallPaymentContext.paymentLabel,
      fakeMixValues: stonewallFakeMixValues,
      fee: stonewallFee,
      labelOverrides: stonewallLabelOverrides,
      secondChangeAddress
    })

    if (!plan) {
      return false
    }

    setFee(plan.fee)

    const alreadyMaterialized = useTransactionBuilderStore
      .getState()
      .outputs.some(
        (output) => output.kind === 'fakeMix' || output.kind === 'change'
      )
    if (alreadyMaterialized) {
      return true
    }

    for (const output of plan.outputs) {
      addOutput(output)
    }

    return true
  }

  function handleOnPressOutput(localId?: string) {
    if (localId === 'current-minerFee') {
      setCurrentOutputLocalId(localId)
      openFeeSheet()
      return
    }

    if (selectedAutoSelectUtxos === 'efficiency') {
      return
    }

    setCurrentOutputLocalId(localId)

    if (localId === CHART_REMAINING_BALANCE_LOCAL_ID) {
      setAddOutputModalVisible(true)
      return
    }

    const outputIndex = outputs.findIndex(
      (output) => output.localId === localId
    )
    if (outputIndex !== -1) {
      setOutputTo(outputs[outputIndex].to)
      setOutputAmount(outputs[outputIndex].amount)
      setOriginalOutputAmount(outputs[outputIndex].amount)
      setOutputLabel(outputs[outputIndex].label)
      adoptBrantaPayee(outputs[outputIndex].branta ?? null)
      setCurrentOutputNumber(outputIndex + 1)
      setAddOutputModalVisible(true)
      return
    }

    const previewIndex = chartStonewallPreviewOutputs.findIndex(
      (output) => output.localId === localId
    )
    if (previewIndex === -1) {
      return
    }

    const preview = chartStonewallPreviewOutputs[previewIndex]
    setOutputTo(preview.to)
    setOutputAmount(preview.amount)
    setOriginalOutputAmount(preview.amount)
    setOutputLabel(preview.label)
    setCurrentOutputNumber(outputs.length + previewIndex + 1)
    setAddOutputModalVisible(true)
  }

  function handleOnPressInput(outpoint: string) {
    const utxo = inputs.get(outpoint)
    if (!utxo) {
      return
    }

    setInputToRemove(utxo)
    setRemoveInputModalVisible(true)
  }

  function handleCancelRemoveInput() {
    setRemoveInputModalVisible(false)
    setInputToRemove(null)
  }

  const rebuildsOnRemove = selectedAutoSelectUtxos === 'privacy'

  function handleConfirmRemoveInput() {
    if (!inputToRemove) {
      return
    }

    if (rebuildsOnRemove) {
      const outpoint = getUtxoOutpoint(inputToRemove)
      const nextExcluded = new Set([...excludedUtxoOutpoints, outpoint])

      if (applyStonewallSelection(nextExcluded)) {
        setRemoveInputModalVisible(false)
        setInputToRemove(null)
      }

      return
    }

    removeInput(inputToRemove)
    setRemoveInputModalVisible(false)
    setInputToRemove(null)
  }

  function tryAddStonewallOutputs(): boolean {
    return materializeStonewallOutputs()
  }

  function handleGoToPreview() {
    setDustErrorOverride('')
    setFeeRate(localFeeRate)
    const totalRequired = committedOutputSats + fundingMinerFee

    if (totalRequired > utxosSelectedValue) {
      toast.error(t('transaction.error.insufficientInputs'))
      return
    }

    for (const output of outputs) {
      if (output.amount > 0 && output.amount < DUST_LIMIT) {
        setDustErrorOverride(t('transaction.error.dustOutputBelowLimit'))
        return
      }
    }

    if (selectedAutoSelectUtxos === 'privacy') {
      if (!tryAddStonewallOutputs()) {
        toast.error(t('transaction.error.ChangeAddressNotAvailable'))
        return
      }

      proceedToPreview()
      return
    }

    if (remainingBalance > 0 && remainingBalance < DUST_LIMIT) {
      setPendingDustAmount(remainingBalance)
      setDustChangeModalVisible(true)
      return
    }

    if (remainingBalance >= DUST_LIMIT) {
      if (!changeAddress) {
        toast.error(t('transaction.error.ChangeAddressNotAvailable'))
        return
      }

      addOutput({
        amount: remainingBalance,
        label: t('sign.changeAddressLabelDefault'),
        to: changeAddress
      })
    }

    proceedToPreview()
  }

  function navigateToPreview() {
    clearPsbt()
    router.navigate(
      `/signer/bitcoin/account/${id}/signAndSend/previewTransaction`
    )
  }

  function proceedToPreview() {
    if (shouldWarnBeforeSend(account)) {
      setSyncWarningVisible(true)
      return
    }
    navigateToPreview()
  }

  function closeSyncWarning() {
    syncWarningAttemptRef.current += 1
    setSyncWarningVisible(false)
  }

  async function handleSyncWarningCheck() {
    syncWarningAttemptRef.current += 1
    const attempt = syncWarningAttemptRef.current
    const isSynced = await checkAccount().catch(() => false)
    if (attempt !== syncWarningAttemptRef.current) {
      return
    }
    if (!isSynced) {
      toast.error(t('transaction.syncWarning.checkFailed'))
      return
    }
    continueToPreviewIfInputsHeld()
  }

  function handleSyncWarningCancel() {
    returnToSendScreen()
  }

  function handleSyncWarningContinue() {
    continueToPreviewIfInputsHeld()
  }

  // The change added for the preview is rebuilt on the next attempt.
  function returnToSendScreen() {
    closeSyncWarning()
    removeEphemeralChangeOutputs([
      changeAddress,
      secondChangeAddress,
      decoyAddress
    ])
  }

  // A sync while the warning was open can spend a selected input.
  function continueToPreviewIfInputsHeld() {
    const accountUtxos =
      useAccountsStore.getState().accounts.find((entry) => entry.id === id)
        ?.utxos ?? []
    const orphaned = getOrphanedInputs(
      useTransactionBuilderStore.getState().inputs.values(),
      accountUtxos
    )
    if (orphaned.length > 0) {
      returnToSendScreen()
      toast.error(
        t('transaction.orphanedInputs.warning', { count: orphaned.length })
      )
      return
    }
    closeSyncWarning()
    navigateToPreview()
  }

  function handleDustToFee() {
    setDustChangeModalVisible(false)
    // Dust absorbed into miner fee — proceed without change output
    proceedToPreview()
  }

  function handleDustToOutputs() {
    setDustChangeModalVisible(false)
    const perOutput = Math.floor(pendingDustAmount / outputs.length)
    const remainder = pendingDustAmount - perOutput * outputs.length

    for (let i = 0; i < outputs.length; i += 1) {
      const extra = perOutput + (i === 0 ? remainder : 0)
      updateOutput(outputs[i].localId, {
        ...outputs[i],
        amount: outputs[i].amount + extra
      })
    }
  }

  function handleSelectUserAutoUtxos() {
    handleOnChangeUtxoSelection('user')
  }

  function handleSelectPrivacyAutoUtxos() {
    handleOnChangeUtxoSelection('privacy')
  }

  function handleSelectEfficiencyAutoUtxos() {
    handleOnChangeUtxoSelection('efficiency')
  }

  const handleTopLayout = (event: LayoutChangeEvent) => {
    const { height } = event.nativeEvent.layout
    setTopGradientHeight(height)
  }
  const handleLoadHistory = () => {
    setLoadHistory(!loadHistory)
  }

  const ownAddressesSet = useMemo(() => {
    const addresses = new Set(
      account ? account.addresses.map((entry) => entry.address.trim()) : []
    )
    for (const address of [changeAddress, secondChangeAddress, decoyAddress]) {
      const normalized = address?.trim()
      if (normalized) {
        addresses.add(normalized)
      }
    }
    return addresses
  }, [account, changeAddress, secondChangeAddress, decoyAddress])

  const txLabelsById = buildTxLabelsById(account?.transactions)
  const outpointLabelsByRef = useMemo(
    () => buildOutpointLabelsByRef(account ?? {}),
    [account]
  )

  const editingOutput =
    outputs.find((output) => output.localId === currentOutputLocalId) ??
    chartStonewallPreviewOutputs.find(
      (output) => output.localId === currentOutputLocalId
    )
  const isEditingStonewallManagedOutput =
    isStonewallManagedOutput(editingOutput) ||
    isStonewallPreviewLocalId(currentOutputLocalId)

  const chartOnPressInput = handleOnPressInput

  return (
    <View
      style={{
        flex: 1,
        position: 'relative'
      }}
    >
      {inputs.size > 0 && (
        <View
          style={{
            height: '100%',
            position: 'absolute',
            width: '100%'
          }}
          pointerEvents="box-none"
        >
          {loadHistory ? (
            <SSMultipleSankeyDiagram
              btcPrice={btcPrice}
              fiatCurrency={fiatCurrency}
              fiatEnabled={fiatEnabled}
              onPressInput={chartOnPressInput}
              onPressOutput={handleOnPressOutput}
              currentOutputLocalId={currentOutputLocalId}
              inputs={inputs}
              outputs={singleTxOutputs}
              feeRate={localFeeRate}
              minerFeeSats={fundingMinerFee}
              multisig={multisig}
              elevatedFeeRateHighlight={elevatedFeeRateHighlight}
              ownAddresses={ownAddressesSet}
              txLabelsById={txLabelsById}
              outpointLabelsByRef={outpointLabelsByRef}
              overlayHeaderHeight={topGradientHeight}
            />
          ) : (
            <SSCurrentTransactionChart
              btcPrice={btcPrice}
              fiatCurrency={fiatCurrency}
              fiatEnabled={fiatEnabled}
              inputs={inputs}
              outputs={singleTxOutputs}
              feeRate={localFeeRate}
              effectiveMinerFeeSats={fundingMinerFee}
              multisig={multisig}
              elevatedFeeRateHighlight={elevatedFeeRateHighlight}
              suppressUnderfundedWarning={deferUnderfundedWarning}
              onPressInput={chartOnPressInput}
              onPressOutput={handleOnPressOutput}
              currentOutputLocalId={currentOutputLocalId}
              ownAddresses={ownAddressesSet}
              txLabelsById={txLabelsById}
              outpointLabelsByRef={outpointLabelsByRef}
              overlayHeaderHeight={topGradientHeight}
            />
          )}
        </View>
      )}
      <View
        style={{
          pointerEvents: 'box-none',
          position: 'absolute',
          width: '100%'
        }}
      >
        <LinearGradient
          style={{
            paddingHorizontal: Layout.mainContainer.paddingHorizontal,
            paddingTop: Layout.vStack.gap.sm,
            pointerEvents: 'box-none',
            width: '100%'
          }}
          onLayout={handleTopLayout}
          locations={[0.19, 0.566, 0.77, 1]}
          colors={['#0A0A0AFF', '#0A0A0A85', '#0A0A0A68', '#0A0A0A00']}
        >
          <SSVStack
            gap="xs"
            itemsCenter
            style={{ flex: 1, pointerEvents: 'box-none' }}
          >
            <SSBlockFeePriceRow
              blockHeight={blockHeight}
              btcPrice={btcPrice}
              fiatCurrency={fiatCurrency}
              nextBlockFee={nextBlockFee}
              blockHeightSource={blockHeightSource}
              onPress={() => router.navigate('/explorer/chaintip')}
            />

            <SSHStack
              gap="sm"
              style={{
                alignItems: 'center',
                flexWrap: 'wrap',
                pointerEvents: 'none'
              }}
            >
              <SSHStack gap="xxs">
                <SSText size="xxs" style={{ color: Colors.gray[75] }}>
                  {inputs.size}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[400] }}>
                  {t('common.of').toLowerCase()}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[75] }}>
                  {account.utxos.length}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[400] }}>
                  {t('common.selected').toLowerCase()}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[400] }}>
                  {t('common.separator')}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[75] }}>
                  {t(autoSelectUtxosTitleKey(selectedAutoSelectUtxos))}
                </SSText>
              </SSHStack>
              <SSHStack gap="xs">
                <SSText size="xxs" style={{ color: Colors.gray[400] }}>
                  {t('common.total')}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[75] }}>
                  {formatNumber(utxosTotalValue, 0, zeroPadding)}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[400] }}>
                  {currencyUnit === 'btc'
                    ? t('bitcoin.btc')
                    : t('bitcoin.sats')}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[75] }}>
                  {formatNumber(
                    satsToFiat(utxosTotalValue, btcPrice, fiatEnabled),
                    2
                  )}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[400] }}>
                  {fiatCurrency}
                </SSText>
              </SSHStack>
            </SSHStack>
            {isUnderfunded ? (
              <SSText
                size="xxs"
                pointerEvents="none"
                style={{
                  color: warning,
                  marginTop: IO_PREVIEW_UNDERFUNDED_WARNING_MARGIN_TOP_PX
                }}
              >
                {t('transaction.error.insufficientInputs')}
              </SSText>
            ) : null}
            <SSVStack gap="xxs" itemsCenter style={{ pointerEvents: 'none' }}>
              <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
                <SSText
                  size="5xl"
                  color="white"
                  weight="ultralight"
                  style={{ lineHeight: 44 }}
                >
                  {formatNumber(utxosSelectedValue, 0, zeroPadding)}
                </SSText>
                <SSText size="lg" color="muted">
                  {currencyUnit === 'btc'
                    ? t('bitcoin.btc')
                    : t('bitcoin.sats')}
                </SSText>
              </SSHStack>
              <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
                <SSText size="sm" color="muted">
                  {formatNumber(
                    satsToFiat(utxosSelectedValue, btcPrice, fiatEnabled),
                    2
                  )}
                </SSText>
                <SSText size="xxs" style={{ color: Colors.gray[500] }}>
                  {fiatCurrency}
                </SSText>
              </SSHStack>
            </SSVStack>
          </SSVStack>
        </LinearGradient>
      </View>
      {/* Overlay gradient rendered LAST so it's on top */}
      <View
        style={{
          height: topGradientHeight,
          opacity: 0.7,
          pointerEvents: 'none',
          position: 'absolute',
          width: '100%'
        }}
      >
        <LinearGradient
          style={{
            height: topGradientHeight,
            paddingHorizontal: Layout.mainContainer.paddingHorizontal,
            paddingTop: Layout.vStack.gap.sm,
            width: '100%'
          }}
          locations={[0, 0.56, 0.77, 1]}
          colors={['#0A0A0AFF', '#0A0A0A85', '#0A0A0A68', '#0A0A0A00']}
        />
      </View>
      <LinearGradient
        locations={[...IO_PREVIEW_BOTTOM_GRADIENT_LOCATIONS]}
        pointerEvents="box-none"
        style={{
          backgroundColor: Colors.transparent,
          bottom: 0,
          flexDirection: 'row',
          justifyContent: 'center',
          paddingBottom: 20 + insets.bottom,
          paddingTop: IO_PREVIEW_BOTTOM_GRADIENT_EXTEND_PX,
          position: 'absolute',
          width: '100%'
        }}
        colors={[...IO_PREVIEW_BOTTOM_GRADIENT_COLORS]}
      >
        <SSVStack
          gap="xs"
          style={{
            marginTop: -IO_PREVIEW_BOTTOM_GRADIENT_EXTEND_PX,
            paddingHorizontal: Layout.mainContainer.paddingHorizontal,
            width: '100%'
          }}
        >
          <SSVStack>
            <SSHStack
              justifyBetween
              style={{ marginBottom: Layout.vStack.gap.sm }}
            >
              <SSPressable
                testID="io-preview-toggle-history"
                onPress={handleLoadHistory}
              >
                <SSHStack gap="xs">
                  {!loadHistory ? (
                    <SSHStack gap="xxs">
                      <SSIconChevronLeft
                        height={6}
                        width={3}
                        stroke={Colors.gray[300]}
                      />
                      <SSIconChevronLeft
                        height={6}
                        width={3}
                        stroke={Colors.gray[300]}
                      />
                    </SSHStack>
                  ) : null}
                  <SSText style={{ color: Colors.gray[300], fontSize: 12 }}>
                    {(loadHistory
                      ? t('transaction.hideHistory')
                      : t('transaction.loadHistory')
                    ).toUpperCase()}
                  </SSText>
                  {loadHistory ? (
                    <SSHStack gap="xxs">
                      <SSIconChevronRight
                        height={6}
                        width={3}
                        stroke={Colors.gray[300]}
                      />
                      <SSIconChevronRight
                        height={6}
                        width={3}
                        stroke={Colors.gray[300]}
                      />
                    </SSHStack>
                  ) : null}
                </SSHStack>
              </SSPressable>
              {payjoinInvoice ? (
                <SSPressable
                  testID="send-payjoin-data"
                  onPress={handleOpenPayjoinData}
                >
                  <SSHStack gap="xs">
                    <SSText style={{ color: Colors.gray[300], fontSize: 12 }}>
                      {t('transaction.build.payjoin.data.open').toUpperCase()}
                    </SSText>
                    <SSHStack gap="xxs">
                      <SSIconChevronRight
                        height={6}
                        width={3}
                        stroke={Colors.gray[300]}
                      />
                      <SSIconChevronRight
                        height={6}
                        width={3}
                        stroke={Colors.gray[300]}
                      />
                    </SSHStack>
                  </SSHStack>
                </SSPressable>
              ) : null}
            </SSHStack>
          </SSVStack>
          {hasOrphanedInputs && (
            <SSOrphanedInputsBanner
              count={orphanedInputs.length}
              onRemove={() => removeOrphanedInputs(account.utxos)}
            />
          )}
          {dustErrorMessage !== '' && (
            <SSDustWarningBanner message={dustErrorMessage} />
          )}
          <SSVStack gap="xs">
            <SSFeeReplacementFlags
              rbf={rbf}
              cpfp={spendsUnconfirmedInput}
              size="xs"
            />
            <SSHStack gap="xs">
              <SSButton
                variant="outline"
                label={t('transaction.build.toolbar.input')}
                style={styles.toolbarButton}
                onPress={() =>
                  router.navigate(
                    `/signer/bitcoin/account/${id}/signAndSend/selectUtxoList`
                  )
                }
              />
              <SSButton
                variant="outline"
                label={t('transaction.build.toolbar.options')}
                style={styles.toolbarButton}
                onPress={() => optionsBottomSheetRef.current?.expand()}
              />
              <SSButton
                variant="outline"
                label={t('transaction.build.toolbar.fee')}
                style={styles.toolbarButton}
                onPress={openFeeSheet}
              />
              <SSButton
                variant="outline"
                label={t('transaction.build.toolbar.output')}
                style={styles.toolbarButton}
                onPress={handleOnPressAddOutput}
              />
            </SSHStack>
            <SSHStack gap="xs">
              <SSButton
                variant="outline"
                label={t('transaction.discard')}
                style={styles.toolbarButton}
                onPress={() => {
                  clearTransaction()
                  router.navigate(`/signer/bitcoin/account/${id}`)
                }}
              />
              <SSButton
                variant="secondary"
                label={
                  outputs.length === 0
                    ? t('transaction.build.add.output.title')
                    : t('transaction.build.toolbar.preview')
                }
                style={{ flex: 1 }}
                disabled={hasOrphanedInputs}
                onPress={
                  outputs.length === 0
                    ? handleOnPressAddOutput
                    : handleGoToPreview
                }
              />
            </SSHStack>
          </SSVStack>
        </SSVStack>
      </LinearGradient>
      <SSModal
        visible={addOutputModalVisible}
        onClose={() => {
          if (addingOutputRef.current) {
            return
          }
          setAddOutputModalVisible(false)
        }}
        fullOpacity
      >
        <View style={{ alignSelf: 'center', maxWidth: 1000, width: '100%' }}>
          <SSScrollView style={{ width: '100%' }}>
            <SSVStack gap="lg" style={{ paddingHorizontal: 16 }}>
              <SSVStack itemsCenter>
                <SSText uppercase>
                  {t('transaction.build.add.output.number', {
                    number: currentOutputNumber
                  })}
                </SSText>
              </SSVStack>
              <SSVStack gap="md">
                <SSVStack gap="none">
                  <View
                    pointerEvents={
                      isEditingStonewallManagedOutput || savingOutput
                        ? 'none'
                        : 'auto'
                    }
                  >
                    <SSAmountInput
                      btcPrice={btcPrice}
                      fiatCurrency={fiatCurrency}
                      fiatEnabled={fiatEnabled}
                      privacyMode={privacyMode}
                      key={`amount-input-${outputsCount}`}
                      min={DUST_LIMIT}
                      max={
                        currentOutputLocalId
                          ? Math.max(
                              remainingSats + originalOutputAmount - minerFee,
                              DUST_LIMIT
                            )
                          : Math.max(remainingSats - minerFee, DUST_LIMIT)
                      }
                      value={outputAmount}
                      remainingSats={
                        currentOutputLocalId
                          ? remainingSats + originalOutputAmount - minerFee
                          : remainingSats - minerFee
                      }
                      onValueChange={(value) => {
                        if (addingOutputRef.current) {
                          return
                        }
                        setOutputAmount(value)
                      }}
                    />
                  </View>
                </SSVStack>
                <SSVStack>
                  <SSTextInput
                    testID="send-output-address"
                    value={outputTo}
                    placeholder={t('transaction.address')}
                    align="left"
                    multiline
                    numberOfLines={4}
                    submitBehavior="submit"
                    returnKeyType="next"
                    onSubmitEditing={() => outputLabelInputRef.current?.focus()}
                    editable={!isEditingStonewallManagedOutput && !savingOutput}
                    style={{
                      fontFamily: Typography.geistMonoRegular,
                      fontSize: 22,
                      height: 110,
                      letterSpacing: 0.5,
                      paddingTop: 12,
                      textAlignVertical: 'top'
                    }}
                    onChangeText={(input) => {
                      const text = input.replaceAll(/[\r\n]/g, '')
                      if (addingOutputRef.current) {
                        return
                      }
                      // Long-press paste / Maestro inputText hit onChangeText,
                      // not the Paste button — still detect Payjoin URIs.
                      if (hasPayjoinParam(text)) {
                        handlePasteFromClipboard(text)
                        return
                      }
                      setOutputTo(text)
                      setPayjoinUri(undefined)
                      adoptBrantaPayee(null)
                    }}
                  />
                  {!isEditingStonewallManagedOutput ? (
                    <SSHStack gap="md">
                      <SSButton
                        testID="send-paste-output"
                        variant="outline"
                        label={t('common.paste')}
                        style={{ flex: 1 }}
                        disabled={savingOutput}
                        onPress={pasteFromClipboard}
                      />
                      <SSButton
                        variant="outline"
                        label={t('camera.scanQRCode')}
                        style={{ flex: 1 }}
                        disabled={savingOutput}
                        onPress={() => {
                          if (addingOutputRef.current) {
                            return
                          }
                          setCameraModalVisible(true)
                        }}
                      />
                    </SSHStack>
                  ) : null}
                </SSVStack>
                <SSBrantaLookupModal />
                {brantaPayee ? <SSBrantaPayee payee={brantaPayee} /> : null}
                <SSBrantaLookupNotice notice={brantaNotice} />
                {brantaLookupMode === 'manual' ? (
                  <SSButton
                    label={t('settings.branta.verify')}
                    variant="outline"
                    disabled={savingOutput || !outputTo}
                    onPress={() => {
                      void verifyBrantaDestination(outputTo)
                    }}
                  />
                ) : null}
                <SSTextInput
                  ref={outputLabelInputRef}
                  testID="send-output-label"
                  multiline
                  numberOfLines={4}
                  placeholder={t('transaction.build.add.label.title')}
                  align="left"
                  editable={!savingOutput}
                  value={outputLabel}
                  onChangeText={(text) => {
                    if (addingOutputRef.current) {
                      return
                    }
                    setOutputLabel(text)
                  }}
                  blurOnSubmit
                  returnKeyType="done"
                  style={{
                    fontSize: 22,
                    height: 110,
                    paddingTop: 12,
                    textAlignVertical: 'top'
                  }}
                />
                <SSHStack>
                  <SSButton
                    label={t('transaction.build.remove.output.title')}
                    variant="danger"
                    style={{ flex: 1 }}
                    disabled={
                      !currentOutputLocalId ||
                      isEditingStonewallManagedOutput ||
                      savingOutput
                    }
                    onPress={handleRemoveOutput}
                  />
                  <SSButton
                    label={t('transaction.build.save.output.title')}
                    variant="secondary"
                    style={{ flex: 1 }}
                    disabled={
                      !outputTo || !outputAmount || !outputLabel || savingOutput
                    }
                    onPress={handleAddOutput}
                  />
                </SSHStack>
              </SSVStack>
            </SSVStack>
          </SSScrollView>
        </View>
      </SSModal>
      <SSModal
        fullOpacity
        visible={removeInputModalVisible}
        label=""
        onClose={handleCancelRemoveInput}
      >
        <SSVStack justifyBetween style={{ flex: 1, width: '100%' }}>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <SSVStack gap="lg" style={{ alignItems: 'center' }}>
              <SSText uppercase weight="bold">
                {t('transaction.build.remove.input.title')}
              </SSText>
              {inputToRemove ? (
                <SSVStack gap="sm" itemsCenter>
                  <SSText color="muted" center>
                    {inputToRemove.label || t('common.noLabel')}
                  </SSText>
                  <SSText center>
                    {formatTxId(inputToRemove.txid, 'wide')}:
                    {inputToRemove.vout}
                  </SSText>
                  <SSText center>
                    {formatNumber(inputToRemove.value, 0, zeroPadding)} sats
                  </SSText>
                </SSVStack>
              ) : null}
              <SSText color="muted" center>
                {rebuildsOnRemove
                  ? t('transaction.build.remove.input.message')
                  : t('transaction.build.remove.input.messageRemoveOnly')}
              </SSText>
            </SSVStack>
          </View>
          <SSVStack gap="md">
            <SSButton
              variant="danger"
              label={
                rebuildsOnRemove
                  ? t('transaction.build.remove.input.confirm')
                  : t('transaction.build.remove.input.confirmRemoveOnly')
              }
              onPress={handleConfirmRemoveInput}
            />
            <SSButton
              variant="ghost"
              label={t('common.cancel')}
              onPress={handleCancelRemoveInput}
            />
          </SSVStack>
        </SSVStack>
      </SSModal>
      <SSBottomSheet
        ref={optionsBottomSheetRef}
        title={t('transaction.build.options.title')}
      >
        <SSVStack>
          <SSVStack gap="xs">
            <SSText color="muted" uppercase>
              {t('transaction.build.options.autoSelect.utxos.label')}
            </SSText>
            <SSHStack gap="xs">
              <SSRadioButton
                variant="outline"
                label={t(autoSelectUtxosTitleKey('user'))}
                selected={selectedAutoSelectUtxos === 'user'}
                style={{ flex: 1 }}
                onPress={handleSelectUserAutoUtxos}
              />
              <SSRadioButton
                variant="outline"
                label={t(autoSelectUtxosTitleKey('privacy'))}
                loading={loadingOptimizeAlgorithm === 'privacy'}
                selected={selectedAutoSelectUtxos === 'privacy'}
                style={{ flex: 1 }}
                onPress={handleSelectPrivacyAutoUtxos}
              />
              <SSRadioButton
                variant="outline"
                label={t(autoSelectUtxosTitleKey('efficiency'))}
                loading={loadingOptimizeAlgorithm === 'efficiency'}
                selected={selectedAutoSelectUtxos === 'efficiency'}
                style={{ flex: 1 }}
                onPress={handleSelectEfficiencyAutoUtxos}
              />
            </SSHStack>
            <SSText color="muted">
              {t(autoSelectUtxosDescriptionKey(selectedAutoSelectUtxos))}
            </SSText>
          </SSVStack>
          <SSVStack>
            <SSButton
              label={t('transaction.build.options.feeControl')}
              variant="outline"
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${id}/signAndSend/feeManagement`
                )
              }
            />
            <SSButton
              label={t('transaction.build.options.importOutputs.title')}
              variant="outline"
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${id}/signAndSend/importOutputs`
                )
              }
            />
          </SSVStack>
        </SSVStack>
      </SSBottomSheet>
      <SSBottomSheet
        ref={payjoinDataBottomSheetRef}
        title={t('transaction.build.payjoin.data.title')}
      >
        {payjoinInvoice ? (
          <SSVStack gap="md">
            <SSVStack gap="xs">
              <SSText color="muted" uppercase size="xs">
                {t('transaction.build.payjoin.data.address')}
              </SSText>
              <SSAddressDisplay
                address={payjoinInvoice.address}
                variant="bare"
              />
            </SSVStack>
            {payjoinInvoice.amountSats !== undefined ? (
              <SSVStack gap="xs">
                <SSText color="muted" uppercase size="xs">
                  {t('transaction.build.payjoin.data.amount')}
                </SSText>
                <SSText>
                  {formatNumber(payjoinInvoice.amountSats)} {t('bitcoin.sats')}
                </SSText>
              </SSVStack>
            ) : null}
            {payjoinInvoice.label ? (
              <SSVStack gap="xs">
                <SSText color="muted" uppercase size="xs">
                  {t('transaction.build.payjoin.data.label')}
                </SSText>
                <SSText>{payjoinInvoice.label}</SSText>
              </SSVStack>
            ) : null}
            {payjoinExpiryLabel ? (
              <SSVStack gap="xs">
                <SSText color="muted" uppercase size="xs">
                  {t('transaction.build.payjoin.data.expires')}
                </SSText>
                <SSText testID="send-payjoin-data-expires">
                  {payjoinExpiryLabel}
                </SSText>
              </SSVStack>
            ) : null}
            <SSVStack gap="xs">
              <SSText color="muted" uppercase size="xs">
                {t('transaction.build.payjoin.data.endpointKind')}
              </SSText>
              <SSText>
                {payjoinInvoice.endpointKind === 'bip77'
                  ? t('transaction.build.payjoin.data.bip77')
                  : t('transaction.build.payjoin.data.bip78')}
              </SSText>
            </SSVStack>
            <SSVStack gap="xs">
              <SSText color="muted" uppercase size="xs">
                {t('transaction.build.payjoin.data.endpoint')}
              </SSText>
              <SSText selectable size="sm">
                {payjoinInvoice.pj}
              </SSText>
            </SSVStack>
            {payjoinInvoice.pjos !== undefined ? (
              <SSVStack gap="xs">
                <SSText color="muted" uppercase size="xs">
                  {t('transaction.build.payjoin.data.pjos')}
                </SSText>
                <SSText>
                  {payjoinInvoice.pjos === 1 ? t('common.yes') : t('common.no')}
                </SSText>
              </SSVStack>
            ) : null}
            <SSVStack gap="xs">
              <SSText color="muted" uppercase size="xs">
                {t('transaction.build.payjoin.data.uri')}
              </SSText>
              <SSText selectable size="sm">
                {payjoinInvoice.uri}
              </SSText>
            </SSVStack>
            <SSButton
              variant="outline"
              label={t('transaction.build.payjoin.data.copyUri')}
              onPress={handleCopyPayjoinUri}
              testID="send-payjoin-copy-uri"
            />
            <SSButton
              variant="ghost"
              label={t('common.close')}
              onPress={() => payjoinDataBottomSheetRef.current?.close()}
            />
          </SSVStack>
        ) : null}
      </SSBottomSheet>
      <SSBottomSheet
        ref={changeFeeBottomSheetRef}
        title={t('transaction.build.update.fee.title')}
        paddingX={false}
      >
        <SSVStack
          style={{
            marginHorizontal: Layout.mainContainer.paddingHorizontal,
            paddingBottom: 24
          }}
        >
          <SSManualFetchButton
            loading={isFetchingNetworkInfo || isFetchingMempoolStatistics}
            network={account.network}
            onPress={fetchFeeData}
          />
          {isAccountAutoConnection ||
          mempoolStatistics ||
          mempoolStatisticsFailed ? (
            <SSFeeRateChart
              mempoolStatistics={mempoolStatistics}
              loadFailed={mempoolStatisticsFailed}
              timeRange="2hours"
            />
          ) : null}
          <SSFeeInput
            value={sheetFeeRate}
            onValueChange={handleFeeRateChange}
            vbytes={transactionSize.vsize}
            max={feeRateSliderMax}
            inputMax={feeRateInputMax}
            estimatedBlock={estimatedTargetBlocks}
            fiatCurrency={fiatCurrency}
            btcPrice={btcPrice}
            fiatEnabled={fiatEnabled}
          />
          <SSButton
            label={t('transaction.build.set.fee')}
            variant="secondary"
            style={{ flex: 1 }}
            onPress={handleSetFeeRate}
          />
          <SSButton
            label={t('common.cancel')}
            variant="ghost"
            onPress={handleCancelFeeRate}
          />
        </SSVStack>
      </SSBottomSheet>
      <SSCameraModal
        visible={cameraModalVisible}
        onClose={() => setCameraModalVisible(false)}
        onContentScanned={handleContentScanned}
        context="bitcoin"
      />
      <SSSendSyncWarningModal
        visible={syncWarningVisible}
        lastSyncedLabel={lastSyncedLabel(account.lastSyncedAt, time.now())}
        isChecking={isChecking}
        isQuickCheck={canQuickCheck({ account })}
        progressLabel={
          account.syncStatus === 'syncing'
            ? syncProgressLabel(account.syncProgress ?? {})
            : undefined
        }
        onCheck={handleSyncWarningCheck}
        onContinue={handleSyncWarningContinue}
        onCancel={handleSyncWarningCancel}
      />
      <SSModal
        fullOpacity
        visible={dustChangeModalVisible}
        label=""
        onClose={() => setDustChangeModalVisible(false)}
      >
        <SSVStack justifyBetween style={{ flex: 1, width: '100%' }}>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <SSVStack gap="lg" style={{ alignItems: 'center' }}>
              <SSText uppercase weight="bold">
                {t('transaction.dustChange.title')}
              </SSText>
              <SSText color="muted" center>
                {t('transaction.dustChange.description', {
                  amount: pendingDustAmount
                })}
              </SSText>
            </SSVStack>
          </View>
          <SSVStack gap="md">
            <SSButton
              variant="secondary"
              label={t('transaction.dustChange.addToFee')}
              onPress={handleDustToFee}
            />
            <SSButton
              variant="outline"
              label={t('transaction.dustChange.addToOutputs')}
              onPress={handleDustToOutputs}
            />
            <SSButton
              variant="ghost"
              label={t('common.cancel')}
              onPress={() => setDustChangeModalVisible(false)}
            />
          </SSVStack>
        </SSVStack>
      </SSModal>
    </View>
  )
}

const styles = StyleSheet.create({
  toolbarButton: {
    backgroundColor: Colors.gray[950],
    flex: 1
  }
})
