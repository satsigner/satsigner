import * as Clipboard from 'expo-clipboard'
import {
  Redirect,
  useFocusEffect,
  useLocalSearchParams,
  useRouter
} from 'expo-router'
import { useMemo, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { Psbt } from 'react-native-bdk-sdk'
import type { PsbtLike } from 'react-native-bdk-sdk'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { broadcastTransaction } from '@/api/bdk'
import { broadcastRawTransaction } from '@/api/broadcast'
import {
  applyManualSenderProposal,
  pollBip77Send,
  sendPayjoin,
  startBip77Send
} from '@/api/payjoin'
import { SSIconSuccess } from '@/components/icons'
import SSAccountPasswordPrompt from '@/components/SSAccountPasswordPrompt'
import SSAddressDisplay from '@/components/SSAddressDisplay'
import SSBrantaPayee from '@/components/SSBrantaPayee'
import SSButton from '@/components/SSButton'
import SSLoader from '@/components/SSLoader'
import SSPsbtTransport from '@/components/SSPsbtTransport'
import SSSuccessCheckAnimation from '@/components/SSSuccessCheckAnimation'
import SSText from '@/components/SSText'
import SSTransactionChart from '@/components/SSTransactionChart'
import SSTransactionDecoded from '@/components/SSTransactionDecoded'
import SSTransactionIdFormatted from '@/components/SSTransactionIdFormatted'
import { PAYJOIN_DEFAULT_PJOS } from '@/constants/payjoin'
import { useAccount } from '@/hooks/useAccount'
import { useAccountPasswordPrompt } from '@/hooks/useAccountPasswordPrompt'
import { useArkBoardFundingIntent } from '@/hooks/useArkBoardFundingIntent'
import useGetAccountWallet from '@/hooks/useGetAccountWallet'
import { useNostrShareTransaction } from '@/hooks/useNostrShareTransaction'
import { useNow } from '@/hooks/useNow'
import { useStateMachine } from '@/hooks/useStateMachine'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t, tn as _tn } from '@/locales'
import {
  blockMovedPaymentFeeBump,
  cosignArkBoardFunding
} from '@/services/arkBoardFunding'
import { fetchRawTransactions } from '@/services/rawTransactions'
import { recordSentTransaction } from '@/services/sentTransaction'
import { useArkStore } from '@/store/ark'
import { useBlockchainStore } from '@/store/blockchain'
import {
  getPayjoinDeps,
  usePayjoinSessionsStore
} from '@/store/payjoinSessions'
import { useSettingsStore } from '@/store/settings'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { Colors } from '@/styles'
import type { Output } from '@/types/models/Output'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import type { PayjoinSession } from '@/types/payjoin'
import type { Network as AppNetwork } from '@/types/settings/blockchain'
import { signAccountPsbt, signAccountTransaction } from '@/utils/accountSigning'
import {
  isArkBoardPayjoinSend,
  txidFromSignedDraft
} from '@/utils/arkBoardDeposit'
import { bitcoinjsNetwork } from '@/utils/bitcoin'
import { psbtPaysVerifiedPayees } from '@/utils/brantaBinding'
import { payeesFromOutputs } from '@/utils/brantaPayee'
import { BROADCAST_IDLE, transitionBroadcast } from '@/utils/broadcastMachine'
import { SigningCancelledError } from '@/utils/errors'
import { formatPayjoinExpiringLabel } from '@/utils/payjoinExpiry'
import {
  compactError,
  mailboxFromUri,
  payjoinLog,
  payjoinWarn
} from '@/utils/payjoinLog'
import { isPayjoinTerminal } from '@/utils/payjoinSessionStatus'
import { preparePayjoinPsbtForWalletSign } from '@/utils/payjoinSign'
import { shouldSuppressPayjoinTransactionChart } from '@/utils/payjoinSignPreview'
import {
  detectEndpointKind,
  hasPayjoinParam,
  parsePayjoinUri
} from '@/utils/payjoinUri'
import {
  buildPayjoinWalletCallbacks,
  findPayjoinMovedPayment
} from '@/utils/payjoinWallet'
import {
  extractTransactionDataFromPSBT,
  extractTransactionIdFromPSBT
} from '@/utils/psbt'
import {
  buildKnownTxIds,
  buildOutpointLabelsByRef,
  buildTxLabelsById
} from '@/utils/sankeyInputLabel'
import {
  buildChartTransactionFromBuilder,
  estimateBuilderTransactionSize,
  getFinalizedTransactionSize,
  getMultisigSpendPolicy
} from '@/utils/transaction'
import type { MultisigSpendPolicy } from '@/utils/transaction'
import { getUtxoOutpoint } from '@/utils/utxo'

const tn = _tn('transaction.build.sign')

function senderPayjoinHintKey(params: {
  checking: boolean
  manual: boolean
  waiting: boolean
}): string {
  if (params.checking) {
    return 'transaction.build.payjoin.stage.checkingProposalHint'
  }
  if (params.waiting) {
    return 'transaction.build.payjoin.waitingReceiverHint'
  }
  if (params.manual) {
    return 'transaction.build.payjoin.manual.hint'
  }
  return 'transaction.build.payjoin.stage.postingOriginalHint'
}

function signStatusTitle(params: {
  broadcasted: boolean
  isMultisigFinal: boolean
  signed: boolean
  signingStopped: boolean
}): string {
  if (params.broadcasted) {
    return t('sent.broadcasted')
  }
  if (params.isMultisigFinal) {
    return tn('readyToBroadcast')
  }
  if (params.signed) {
    return tn('signed')
  }
  return tn(params.signingStopped ? 'notSigned' : 'signing')
}

function reportManualImportError(error: unknown) {
  if (error instanceof SigningCancelledError) {
    return
  }
  toast.error(t('transaction.build.payjoin.manual.importFailed'))
}

function buildSignTransactionChartModel(
  psbt: PsbtLike | null,
  inputs: Map<string, Utxo>,
  outputs: Output[],
  finalizedTxHex: string,
  appNetwork: AppNetwork,
  multisig?: MultisigSpendPolicy
): Transaction | null {
  if (!psbt) {
    return null
  }

  const { size, vsize } =
    getFinalizedTransactionSize(finalizedTxHex) ??
    estimateBuilderTransactionSize(inputs, outputs, multisig)

  // Prefer PSBT I/O (what will be signed/broadcast) over builder store state.
  const psbtBase64 = typeof psbt.toBase64 === 'function' ? psbt.toBase64() : ''
  const extracted = psbtBase64
    ? extractTransactionDataFromPSBT(psbtBase64, appNetwork)
    : null

  // Derive the id from the PSBT bytes (ground truth). The store's psbt may
  // be a mock or a foreign Psbt implementation — txid() is not guaranteed.
  if (__DEV__ && typeof psbt.txid !== 'function') {
    // eslint-disable-next-line no-console
    console.warn('[signTransaction] psbt without txid():', {
      keys: Object.keys(psbt),
      type: typeof psbt
    })
  }
  const txid =
    (psbtBase64 ? extractTransactionIdFromPSBT(psbtBase64) : '') ||
    (typeof psbt.txid === 'function' ? psbt.txid() : '')

  if (extracted && extracted.inputs.length > 0) {
    const vin: Transaction['vin'] = extracted.inputs.map((input) => {
      const storeInput = inputs.get(
        getUtxoOutpoint({ txid: input.txid, vout: input.vout })
      )
      return {
        label: storeInput?.label || input.label || '',
        previousOutput: { txid: input.txid, vout: input.vout },
        scriptSig: '',
        sequence: 0,
        value: input.value,
        witness: []
      }
    })

    const usedOutputLocalIds = new Set<string>()
    const vout = extracted.outputs.map((output) => {
      const match = outputs.find(
        (candidate) =>
          !usedOutputLocalIds.has(candidate.localId) &&
          candidate.to === output.address &&
          candidate.amount === output.value
      )
      if (match) {
        usedOutputLocalIds.add(match.localId)
      }
      return {
        address: output.address,
        kind: match?.kind,
        label: match?.label || output.label || '',
        script: output.script,
        value: output.value
      }
    })

    return {
      fee: extracted.fee,
      id: txid,
      lockTimeEnabled: false,
      prices: {},
      received: 0,
      sent: 0,
      size,
      type: 'send' as const,
      vin,
      vout,
      vsize
    }
  }

  return {
    ...buildChartTransactionFromBuilder(inputs, outputs, txid, multisig),
    size,
    vsize
  }
}

function getBdkInnerMessage(error: unknown): string | undefined {
  if (!(error instanceof Error) || !('inner' in error)) {
    return undefined
  }
  const { inner } = error
  if (!inner || typeof inner !== 'object' || !('message' in inner)) {
    return undefined
  }
  const msg = inner.message
  if (typeof msg !== 'string' || msg.length === 0) {
    return undefined
  }
  return msg
}

function broadcastFailureUserMessage(error: unknown): string {
  const inner = getBdkInnerMessage(error)
  if (inner) {
    return inner
  }
  if (error instanceof Error) {
    return error.message
  }
  return 'Failed to broadcast transaction'
}

export default function SignTransaction() {
  const router = useRouter()
  const { id } = useLocalSearchParams<AccountSearchParams>()

  const [
    psbt,
    setPsbt,
    signedTx,
    signedPsbtBase64,
    setSignedTx,
    inputs,
    outputs,
    broadcasted,
    setBroadcasted,
    payjoinUri,
    clearTransaction
  ] = useTransactionBuilderStore(
    useShallow((state) => [
      state.psbt,
      state.setPsbt,
      state.signedTx,
      state.signedPsbtBase64,
      state.setSignedTx,
      state.inputs,
      state.outputs,
      state.broadcasted,
      state.setBroadcasted,
      state.payjoinUri,
      state.clearTransaction
    ])
  )
  const payjoinEnabled = useSettingsStore((s) => s.payjoinEnabled)
  const payjoinCoordinationMode = useSettingsStore(
    (s) => s.payjoinCoordinationMode
  )
  const isManualPayjoin = payjoinCoordinationMode === 'manual'
  const senderSessionExpiresAt = usePayjoinSessionsStore((state) =>
    id && payjoinUri
      ? state.getActiveSenderSession(id, payjoinUri)?.expiresAt
      : undefined
  )
  const nowMs = useNow()
  const payjoinExpiringLabel = formatPayjoinExpiringLabel(
    senderSessionExpiresAt,
    nowMs
  )
  const [payjoinStatus, setPayjoinStatus] = useState<string | null>(null)
  const [waitingForReceiver, setWaitingForReceiver] = useState(false)
  const [checkingPayjoin, setCheckingPayjoin] = useState(false)
  const [manualOriginalPsbt, setManualOriginalPsbt] = useState<string | null>(
    null
  )
  const [manualBusy, setManualBusy] = useState(false)
  const payjoinBusyRef = useRef(false)
  const payjoinSkippedRef = useRef(false)
  const account = useAccount(id)
  const ownAddresses = new Set(account?.addresses?.map((a) => a.address))
  const txLabelsById = useMemo(
    () => buildTxLabelsById(account?.transactions),
    [account?.transactions]
  )
  const knownTxIds = useMemo(
    () => buildKnownTxIds(account?.transactions),
    [account?.transactions]
  )
  const outpointLabelsByRef = useMemo(
    () => buildOutpointLabelsByRef(account ?? {}),
    [account]
  )
  const shareInDevicesGroupChat = useNostrShareTransaction(account)
  const wallet = useGetAccountWallet(id)
  const passwordPrompt = useAccountPasswordPrompt()
  const [selectedNetwork, configs] = useBlockchainStore(
    useShallow((state) => [state.selectedNetwork, state.configs])
  )

  // The selected network can differ from the account's (Ark account tabs do
  // not switch it), and a transaction must reach its own network's server.
  const accountNetwork = account?.network ?? selectedNetwork
  const currentConfig = configs[accountNetwork]

  const [signed, setSigned] = useState(false)
  const [signingStopped, setSigningStopped] = useState(false)
  const { state: broadcastState, send: sendBroadcastEvent } = useStateMachine(
    transitionBroadcast,
    BROADCAST_IDLE
  )
  const broadcasting = broadcastState.status === 'broadcasting'
  const [rawTx, setRawTx] = useState('')
  const [payjoinOriginalPsbt, setPayjoinOriginalPsbt] = useState<
    string | undefined
  >()

  const trimmedRawTx = rawTx.trim()
  const movedPayment = payjoinUri
    ? findPayjoinMovedPayment(outputs, trimmedRawTx, accountNetwork, {
        originalPsbtBase64: payjoinOriginalPsbt,
        ownedAddresses: ownAddresses
      })
    : undefined
  const arkBoardIntent = useArkBoardFundingIntent(outputs)
  const isArkBoardFunding = arkBoardIntent !== undefined
  // A board funding tx must reach the network only after the Ark server
  // cosigned it, so it is never handed out for external broadcast.
  const canCopySignedTx =
    !isArkBoardFunding &&
    signed &&
    !!rawTx &&
    trimmedRawTx.length >= 20 &&
    /^[0-9a-fA-F]+$/.test(trimmedRawTx) &&
    !trimmedRawTx.toLowerCase().startsWith('70736274')

  async function handleCopySignedTx() {
    if (!canCopySignedTx) {
      toast.error(tn('copySignedTxUnavailable'))
      return
    }
    try {
      await Clipboard.setStringAsync(trimmedRawTx)
      toast.success(t('common.copiedToClipboard'))
    } catch {
      toast.error(tn('copySignedTxUnavailable'))
    }
  }

  // Keep Skia unmounted while the directory wait / Manual handoff is open
  // (2GB AVDs). Once the proposal is signed, show the Payjoin transaction so
  // the sender can review it before broadcast.
  const suppressTransactionChart = shouldSuppressPayjoinTransactionChart({
    negotiating: waitingForReceiver || !!payjoinStatus || !!manualOriginalPsbt,
    signed
  })

  const transaction = suppressTransactionChart
    ? null
    : buildSignTransactionChartModel(
        psbt ?? null,
        inputs,
        outputs,
        rawTx,
        accountNetwork,
        account && getMultisigSpendPolicy(account)
      )

  // The store's psbt may be a mock without txid() — derive from the PSBT
  // bytes first, same ground-truth rule as the chart model.
  const displayTxid = (() => {
    const signedTxid = txidFromSignedDraft(signedPsbtBase64, signedTx)
    if (signedTxid) {
      return signedTxid
    }
    if (!psbt) {
      return ''
    }
    const base64 = typeof psbt.toBase64 === 'function' ? psbt.toBase64() : ''
    return (
      (base64 ? extractTransactionIdFromPSBT(base64) : '') ||
      (typeof psbt.txid === 'function' ? psbt.txid() : '')
    )
  })()

  function handleBroadcastSingleSig() {
    if (!psbt || !wallet) {
      throw new Error('Empty PSBT or wallet')
    }
    return broadcastTransaction(
      wallet,
      psbt,
      currentConfig.server.backend,
      currentConfig.server.url,
      currentConfig.server.rpcCredentials
    ).then((txid) => txid)
  }

  async function handleBroadcastMultiSig() {
    if (!signedTx) {
      throw new Error('Empty signed transaction')
    }

    if (typeof signedTx !== 'string' || signedTx.length === 0) {
      throw new Error('Invalid signedTx: empty or invalid format')
    }

    if (!/^[a-fA-F0-9]+$/.test(signedTx)) {
      throw new Error('Invalid signedTx: not a valid hex string')
    }

    if (signedTx.length < 100) {
      throw new Error('Invalid signedTx: too short to be a valid transaction')
    }

    await broadcastRawTransaction(
      signedTx,
      currentConfig.server,
      accountNetwork
    )
  }

  async function cosignArkBoardBeforeBroadcast() {
    if (!arkBoardIntent || !account) {
      return
    }
    const psbtBase64 = psbt?.toBase64()
    if (!psbtBase64 || !signedTx) {
      throw new Error(t('ark.board.cosign.error.invalidPsbt'))
    }
    await cosignArkBoardFunding({
      intent: arkBoardIntent,
      network: account.network,
      psbtBase64,
      signedTxHex: signedTx
    })
  }

  async function broadcastAndNavigate() {
    await cosignArkBoardBeforeBroadcast()

    if (signedTx) {
      await handleBroadcastMultiSig()
    } else if (psbt) {
      const broadcastResult = await handleBroadcastSingleSig()
      if (!broadcastResult) {
        throw new Error('Broadcast failed')
      }
    } else {
      throw new Error('No transaction to broadcast')
    }

    setBroadcasted(true)
    if (id) {
      // Only a negotiation still running for this send ends with it; sessions
      // that already fell back, expired or failed keep their own outcome.
      const store = usePayjoinSessionsStore.getState()
      for (const session of store.sessions) {
        if (
          session.accountId !== id ||
          session.role !== 'sender' ||
          isPayjoinTerminal(session.status)
        ) {
          continue
        }
        store.updateSessionStatus(session.id, 'completed')
      }
    }
    // The hex is what went out: a final transaction imported over an older
    // combined PSBT can carry another txid when an input is not segwit.
    const sentTxid = txidFromSignedDraft(undefined, signedTx) ?? displayTxid
    if (id && sentTxid) {
      recordSentTransaction(id, sentTxid)
    }
    navigateAfterBroadcast(sentTxid)
    // The next send on this account must start from an empty builder.
    clearTransaction()
  }

  function navigateAfterBroadcast(sentTxid: string) {
    const builder = useTransactionBuilderStore.getState()
    if (isArkBoardPayjoinSend(builder.outputs, builder.payjoinUri)) {
      const arkAccountId = useArkStore
        .getState()
        .accounts.find((arkAccount) => arkAccount.bitcoinAccountId === id)?.id
      if (arkAccountId) {
        toast.success(t('ark.board.payjoinBroadcasted'))
        router.replace(`/signer/ark/account/${arkAccountId}`)
        return
      }
    }
    if (isArkBoardFunding) {
      toast.success(t('ark.board.fundingBroadcasted'))
    }
    router.navigate({
      params: {
        arkAccountId: arkBoardIntent?.arkAccountId,
        id,
        txid: sentTxid
      },
      pathname:
        '/signer/bitcoin/account/[id]/signAndSend/transactionConfirmation'
    })
  }

  // Back from the confirmation, or a stale link, finds the builder empty:
  // that send is over, so return to the account.
  function leaveEmptySendFlow() {
    if (!account) {
      return
    }
    router.dismissTo(`/signer/bitcoin/account/${account.id}`)
  }

  function failBroadcast(error: unknown) {
    sendBroadcastEvent({ type: 'failed' })
    toast.error(broadcastFailureUserMessage(error))
  }

  // The machine takes the start synchronously, so a second tap in the same
  // frame is refused before it can send the transaction again.
  async function handleBroadcastTransaction() {
    if (broadcasted) {
      toast.error(t('sign.broadcast.alreadyBroadcast'))
      return
    }
    if (!sendBroadcastEvent({ type: 'start' })) {
      toast.info(t('sign.broadcast.inProgress'))
      return
    }

    try {
      await broadcastAndNavigate()
      sendBroadcastEvent({ type: 'succeeded' })
    } catch (error) {
      failBroadcast(error)
    }
  }

  function handleShareWithNostrGroup() {
    const { errorKey } = shareInDevicesGroupChat(
      signedPsbtBase64 ?? psbt?.toBase64() ?? signedTx
    )
    if (errorKey) {
      toast.error(t(errorKey))
    }
  }

  const paymentAmountSats = useMemo(
    () =>
      outputs.reduce(
        (sum, o) =>
          sum + (o.kind === 'change' || o.kind === 'fakeMix' ? 0 : o.amount),
        0
      ),
    [outputs]
  )

  function buildCallbacks() {
    if (!wallet || !account) {
      throw new Error('Missing wallet or account')
    }
    const store = usePayjoinSessionsStore.getState()
    const network = bitcoinjsNetwork(account.network)
    return buildPayjoinWalletCallbacks({
      hasSeenInput: (outpoint) => store.hasSeenInput(outpoint),
      markInputSeen: (outpoint) => store.markInputSeen(outpoint),
      network,
      outputs,
      ownedAddresses: [
        ...(account.addresses ?? []).map((a) => a.address),
        ...outputs.filter((o) => o.kind === 'change').map((o) => o.to)
      ],
      // A protected account asks again here: the proposal is a second
      // signature. A cancel throws, which every payjoin path turns into the
      // fallback that signs the original instead.
      signPsbt: async (proposalBase64) => {
        if (payjoinSkippedRef.current) {
          throw new SigningCancelledError('user skipped payjoin')
        }
        const utxos = [...inputs.values()]
        const prepared = await preparePayjoinPsbtForWalletSign({
          fetchPrevTxHexes: (txids) =>
            fetchRawTransactions(txids, currentConfig.server),
          getPrevTxHex: (txid) => wallet.getTx(txid),
          psbtBase64: proposalBase64,
          utxos
        })
        const proposal = new Psbt(prepared)
        const outcome = await signAccountPsbt({
          account,
          psbt: proposal,
          reason: t('accountPassword.reason.payjoinProposal'),
          requestSecrets: passwordPrompt.requestAccountSecrets,
          wallet
        })
        if (outcome === 'cancelled') {
          throw new SigningCancelledError('payjoin proposal signing cancelled')
        }
        return proposal.toBase64()
      },
      transactions: account.transactions ?? [],
      utxos: [...inputs.values()]
    })
  }

  function applyPayjoinProposal(psbtBase64: string) {
    const payjoinPsbt = new Psbt(psbtBase64)
    const hex = payjoinPsbt.extractTxHex()
    if (!payjoinOriginalPsbt && typeof psbt?.toBase64 === 'function') {
      setPayjoinOriginalPsbt(psbt.toBase64())
    }
    // Before the signed transaction can be copied, shared or broadcast.
    blockMovedPaymentFeeBump({
      network: accountNetwork,
      outputs,
      signedTxHex: hex
    })
    setPsbt(payjoinPsbt)
    // Persist into the draft so a crash mid-broadcast can resume signed.
    setSignedTx(hex, psbtBase64)
    setSigned(true)
    setRawTx(hex)
    setWaitingForReceiver(false)
    setPayjoinStatus(t('transaction.build.payjoin.success'))
    toast.success(t('transaction.build.payjoin.success'))
  }

  async function signOriginalTransaction() {
    if (!wallet || !psbt || !account) {
      return
    }
    if (!psbtPaysVerifiedPayees(psbt.toBase64(), outputs, accountNetwork)) {
      setWaitingForReceiver(false)
      setPayjoinStatus(null)
      setSigningStopped(true)
      toast.error(t('settings.branta.mismatch'))
      return
    }
    setSigningStopped(false)
    const result = await signAccountTransaction({
      account,
      psbtBase64: psbt.toBase64(),
      reason: t('accountPassword.reason.sign'),
      requestSecrets: passwordPrompt.requestAccountSecrets,
      wallet
    })
    setWaitingForReceiver(false)
    setPayjoinStatus(null)
    if (result.status === 'signed') {
      setSigned(true)
      setPsbt(result.psbt)
      setSignedTx(result.hex, result.psbtBase64)
      setRawTx(result.hex)
      return
    }
    setSigningStopped(true)
    if (result.status === 'cancelled') {
      toast.info(t('accountPassword.prompt.signCancelled'))
      return
    }
    toast.error(t('transaction.preview.signingFailed'))
  }

  function enterWaitingForReceiver() {
    setWaitingForReceiver(true)
    setPayjoinStatus(t('transaction.build.payjoin.waitingReceiver'))
  }

  async function pollSenderSession(session: PayjoinSession) {
    const pollCallbacks = buildCallbacks()
    const result = await pollBip77Send({
      callbacks: pollCallbacks,
      deps: getPayjoinDeps(),
      outputScriptsHex: pollCallbacks.outputScriptsHex,
      paymentAmountSats: session.amountSats ?? paymentAmountSats,
      session,
      timeoutMs: 15_000
    })
    payjoinLog('ui pollBip77Send result', {
      kind: result.kind,
      mailbox: mailboxFromUri(session.uri)
    })
    if (result.kind === 'proposal') {
      applyPayjoinProposal(result.result.psbtBase64)
      return
    }
    if (result.kind === 'waiting') {
      enterWaitingForReceiver()
      return
    }
    payjoinWarn('ui poll fallback', {
      mailbox: mailboxFromUri(session.uri),
      reason: compactError(result.reason)
    })
    toast.warning(t('transaction.build.payjoin.fallback'))
    void signOriginalTransaction()
  }

  async function pollPersistedSender(session: PayjoinSession) {
    if (!wallet || !account || payjoinBusyRef.current || signed) {
      return
    }
    payjoinBusyRef.current = true
    setCheckingPayjoin(true)
    setPayjoinStatus(t('transaction.build.payjoin.stage.checkingProposal'))
    await pollSenderSession(session)
      .catch((error: unknown) => {
        payjoinWarn('ui poll threw', { error: compactError(error) })
        toast.warning(t('transaction.build.payjoin.fallback'))
        void signOriginalTransaction()
      })
      .finally(() => {
        payjoinBusyRef.current = false
        setCheckingPayjoin(false)
      })
  }

  function findSenderSession() {
    if (!id || !payjoinUri) {
      return undefined
    }
    return usePayjoinSessionsStore
      .getState()
      .getActiveSenderSession(id, payjoinUri)
  }

  function endSkippedSenderSession() {
    const session = findSenderSession()
    if (!session) {
      return
    }
    usePayjoinSessionsStore
      .getState()
      .updateSessionStatus(session.id, 'fallback', {
        error: 'user skipped payjoin',
        nativeState: undefined
      })
  }

  function skipPayjoinAndSign() {
    payjoinSkippedRef.current = true
    endSkippedSenderSession()
    setManualOriginalPsbt(null)
    toast.warning(t('transaction.build.payjoin.fallback'))
    void signOriginalTransaction()
  }

  async function importManualProposal(
    proposalPsbtBase64: string,
    manualOriginalPsbt: string
  ) {
    const callbacks = buildCallbacks()
    const result = await applyManualSenderProposal({
      callbacks,
      disableOutputSubstitution: PAYJOIN_DEFAULT_PJOS === 0,
      originalPsbtBase64: manualOriginalPsbt,
      outputScriptsHex: callbacks.outputScriptsHex,
      paymentAmountSats,
      proposalPsbtBase64
    })
    if (!result.ok || !result.usedPayjoin) {
      toast.error(
        result.ok
          ? (result.reason ?? t('transaction.build.payjoin.fallback'))
          : result.error
      )
      return
    }
    setManualOriginalPsbt(null)
    applyPayjoinProposal(result.psbtBase64)
  }

  async function handleImportManualProposal(proposalPsbtBase64: string) {
    if (!manualOriginalPsbt || !wallet || !account) {
      return
    }
    setManualBusy(true)
    await importManualProposal(proposalPsbtBase64, manualOriginalPsbt)
      .catch(reportManualImportError)
      .finally(() => setManualBusy(false))
  }

  function enterManualPayjoinHandoff() {
    if (!psbt) {
      return
    }
    const originalBase64 = psbt.toBase64()
    setManualOriginalPsbt(originalBase64)
    setPayjoinStatus(t('transaction.build.payjoin.manual.waiting'))
    setWaitingForReceiver(false)
  }

  async function sendOriginalForPayjoin(
    psbt: PsbtLike,
    payjoinUri: string,
    id: string
  ) {
    const originalBase64 = psbt.toBase64()
    const callbacks = buildCallbacks()
    const parsed = parsePayjoinUri(payjoinUri)
    const endpointKind =
      parsed.endpointKind ??
      (parsed.params ? detectEndpointKind(parsed.params.pj) : 'bip77')

    // BIP78 needs an always-on endpoint — keep the blocking path.
    if (endpointKind === 'bip78') {
      payjoinLog('ui sendPayjoin start (bip78)', {
        mailbox: mailboxFromUri(payjoinUri)
      })
      const result = await sendPayjoin({
        accountId: id,
        callbacks,
        deps: getPayjoinDeps(),
        originalPsbtBase64: originalBase64,
        outputScriptsHex: callbacks.outputScriptsHex,
        payjoinUri,
        paymentAmountSats
      })
      payjoinLog('ui sendPayjoin result', {
        ok: result.ok,
        usedPayjoin: result.ok ? result.usedPayjoin : false
      })
      if (payjoinSkippedRef.current) {
        return
      }
      if (result.ok && result.usedPayjoin) {
        applyPayjoinProposal(result.psbtBase64)
        return
      }
      payjoinWarn('ui bip78 fallback', {
        reason: result.ok ? result.reason : result.error
      })
      toast.warning(t('transaction.build.payjoin.fallback'))
      void signOriginalTransaction()
      return
    }

    // BIP77: post original, then allow switching to Receive and resume.
    payjoinLog('ui startBip77Send', {
      amountSats: paymentAmountSats,
      mailbox: mailboxFromUri(payjoinUri)
    })
    const started = await startBip77Send({
      accountId: id,
      callbacks,
      deps: getPayjoinDeps(),
      originalPsbtBase64: originalBase64,
      outputScriptsHex: callbacks.outputScriptsHex,
      payjoinUri,
      paymentAmountSats,
      quickPollMs: 3000
    })
    payjoinLog('ui startBip77Send result', {
      kind: started.kind,
      mailbox: mailboxFromUri(payjoinUri),
      reason:
        started.kind === 'fallback' ? compactError(started.reason) : undefined
    })

    if (payjoinSkippedRef.current) {
      endSkippedSenderSession()
      return
    }
    if (started.kind === 'proposal') {
      applyPayjoinProposal(started.result.psbtBase64)
      return
    }
    if (started.kind === 'waiting') {
      enterWaitingForReceiver()
      return
    }
    payjoinWarn('ui start fallback', {
      mailbox: mailboxFromUri(payjoinUri),
      reason: compactError(started.reason)
    })
    toast.warning(t('transaction.build.payjoin.fallback'))
    void signOriginalTransaction()
  }

  async function startOrResumePayjoinSign() {
    if (signedTx) {
      setSigned(true)
      setRawTx(signedTx)
      if (!psbt && signedPsbtBase64) {
        setPsbt(new Psbt(signedPsbtBase64))
      }
      return
    }
    if (!psbt) {
      leaveEmptySendFlow()
      return
    }
    if (
      !wallet ||
      !account ||
      !id ||
      signed ||
      payjoinBusyRef.current ||
      manualOriginalPsbt
    ) {
      return
    }

    if (
      payjoinEnabled &&
      isManualPayjoin &&
      account.policyType === 'singlesig'
    ) {
      enterManualPayjoinHandoff()
      return
    }

    const shouldPayjoin =
      payjoinEnabled &&
      !isManualPayjoin &&
      account.policyType === 'singlesig' &&
      !!payjoinUri &&
      hasPayjoinParam(payjoinUri)

    if (!shouldPayjoin || !payjoinUri) {
      void signOriginalTransaction()
      return
    }

    const activeSender = findSenderSession()
    if (activeSender) {
      await pollPersistedSender(activeSender)
      return
    }

    payjoinBusyRef.current = true
    setPayjoinStatus(t('transaction.build.payjoin.stage.postingOriginal'))
    await sendOriginalForPayjoin(psbt, payjoinUri, id)
      .catch((error: unknown) => {
        payjoinWarn('ui send threw', { error: compactError(error) })
        if (payjoinSkippedRef.current) {
          return
        }
        toast.warning(t('transaction.build.payjoin.fallback'))
        void signOriginalTransaction()
      })
      .finally(() => {
        payjoinBusyRef.current = false
      })
  }

  // Pinned to the first render's closure, as the former useCallback(fn, []):
  // useFocusEffect re-runs whenever the callback identity changes.
  const [startOrResumePayjoinSignOnFocus] = useState(() => () => {
    void startOrResumePayjoinSign()
  })
  useFocusEffect(startOrResumePayjoinSignOnFocus)

  function handleCheckPayjoinResponse() {
    const session = findSenderSession()
    if (!session) {
      toast.warning(t('transaction.build.payjoin.fallback'))
      void signOriginalTransaction()
      return
    }
    void pollPersistedSender(session)
  }

  function handleOpenAccounts() {
    // replace avoids remounting signAndSend layouts with a missing account id
    // (that crashed on account.name during dismiss/navigate transitions).
    router.replace('/signer/bitcoin/accountList')
  }

  const brantaPayees = payeesFromOutputs(outputs)
  const showPayjoinWait = !signed && !!payjoinStatus && !manualOriginalPsbt
  const senderHintKey = senderPayjoinHintKey({
    checking: checkingPayjoin,
    manual: !!manualOriginalPsbt,
    waiting: waitingForReceiver
  })

  if (!account) {
    return <Redirect href="/" />
  }

  // A signed draft restored after a restart has no psbt until the focus
  // effect rebuilds it, and a finalized transaction hex may have none at all.
  // With neither, the focus effect leaves, or the confirmation is opening
  // after the broadcast cleared the builder.
  if (!psbt && !signedTx) {
    return null
  }

  return (
    <SSMainLayout style={{ paddingBottom: 20, paddingTop: 0 }}>
      <ScrollView>
        <SSVStack justifyBetween style={{ minHeight: '100%' }}>
          <SSVStack itemsCenter>
            {showPayjoinWait ? (
              <SSVStack gap="lg" itemsCenter>
                <SSText size="md" uppercase weight="light">
                  {t('transaction.payjoin.send')}
                </SSText>
                <SSLoader size={160} />
                <SSVStack gap="sm" itemsCenter>
                  <SSText testID="send-payjoin-status" size="md" center>
                    {payjoinStatus}
                  </SSText>
                  <SSText color="muted" size="sm" center>
                    {t(senderHintKey)}
                  </SSText>
                  {payjoinExpiringLabel ? (
                    <SSText
                      testID="send-payjoin-expiring"
                      color="muted"
                      size="xs"
                      center
                    >
                      {payjoinExpiringLabel}
                    </SSText>
                  ) : null}
                </SSVStack>
              </SSVStack>
            ) : !signed && payjoinStatus ? (
              <SSVStack gap="sm" itemsCenter>
                <SSHStack
                  gap="sm"
                  style={{ alignItems: 'center', justifyContent: 'center' }}
                >
                  <SSLoader size={18} />
                  <SSText
                    testID="send-payjoin-status"
                    color="muted"
                    size="sm"
                    center
                  >
                    {payjoinStatus}
                  </SSText>
                </SSHStack>
                <SSText color="muted" size="sm" center>
                  {t(senderHintKey)}
                </SSText>
              </SSVStack>
            ) : (
              <SSText
                testID="send-payjoin-status"
                size="md"
                uppercase
                weight="light"
              >
                {signStatusTitle({
                  broadcasted,
                  isMultisigFinal:
                    account.policyType === 'multisig' && !!signedTx,
                  signed,
                  signingStopped
                })}
              </SSText>
            )}

            {signed && !broadcasted && (
              <SSIconSuccess width={159} height={159} variant="outline" />
            )}
            {signed && !broadcasted && movedPayment ? (
              <SSVStack gap="sm" itemsCenter widthFull>
                <SSText
                  testID="send-payjoin-moved"
                  size="sm"
                  center
                  style={{ color: Colors.warning }}
                >
                  {t('transaction.build.payjoin.moved.hint')}
                </SSText>
                <SSVStack gap="xs" widthFull>
                  <SSText color="muted" size="xs" uppercase center>
                    {t('transaction.build.payjoin.moved.entered')}
                  </SSText>
                  <SSAddressDisplay
                    address={movedPayment.enteredAddress}
                    size="sm"
                    variant="outline"
                  />
                </SSVStack>
                <SSVStack gap="xs" widthFull>
                  <SSText color="muted" size="xs" uppercase center>
                    {t('transaction.build.payjoin.moved.paid')}
                  </SSText>
                  {movedPayment.paidAddress ? (
                    <SSAddressDisplay
                      address={movedPayment.paidAddress}
                      size="sm"
                      variant="outline"
                    />
                  ) : (
                    <SSText size="xs" center>
                      {t('transaction.build.payjoin.moved.noAddress')}
                    </SSText>
                  )}
                </SSVStack>
              </SSVStack>
            ) : null}
            {signed && !broadcasted && payjoinStatus && !movedPayment ? (
              <SSVStack gap="xs" itemsCenter>
                <SSText
                  testID="send-payjoin-ready"
                  color="muted"
                  size="sm"
                  center
                >
                  {payjoinStatus}
                </SSText>
                <SSText
                  testID="send-payjoin-review-hint"
                  color="muted"
                  size="sm"
                  center
                >
                  {t('transaction.build.payjoin.reviewHint')}
                </SSText>
              </SSVStack>
            ) : null}
            {!signed && !signingStopped && !broadcasted && !payjoinStatus ? (
              <SSLoader size={160} />
            ) : null}
            {broadcasted && <SSSuccessCheckAnimation />}
          </SSVStack>

          {showPayjoinWait ? null : (
            <SSVStack>
              <SSVStack gap="xxs">
                <SSText color="muted" size="sm" uppercase>
                  {t('transaction.id')}
                </SSText>
                <SSTransactionIdFormatted size="lg" value={displayTxid} />
              </SSVStack>

              {transaction ? (
                <SSVStack gap="xxs">
                  <SSText color="muted" size="sm" uppercase>
                    {t('transaction.build.preview.contents')}
                  </SSText>
                  <View style={{ overflow: 'hidden', width: '100%' }}>
                    <SSTransactionChart
                      transaction={transaction}
                      ownAddresses={ownAddresses}
                      txLabelsById={txLabelsById}
                      knownTxIds={knownTxIds}
                      outpointLabelsByRef={outpointLabelsByRef}
                      scale={0.9}
                      showUnspentLabel={false}
                      onOpenLinkedTx={(linkedTxId) =>
                        router.push(
                          `/signer/bitcoin/account/${id}/transaction/${linkedTxId}`
                        )
                      }
                    />
                  </View>
                </SSVStack>
              ) : null}
              <SSVStack gap="xxs">
                <SSText color="muted" size="sm" uppercase>
                  {tn('transaction')}
                </SSText>
                {rawTx !== '' && !suppressTransactionChart ? (
                  <>
                    {(() => {
                      const isValidHex =
                        /^[a-fA-F0-9]+$/.test(rawTx) && rawTx.length >= 8

                      if (!isValidHex) {
                        return (
                          <SSText color="muted" size="sm">
                            Invalid transaction format: {rawTx.slice(0, 100)}
                            ...
                          </SSText>
                        )
                      }

                      const isPossiblyPSBT = rawTx
                        .toLowerCase()
                        .startsWith('70736274')

                      if (isPossiblyPSBT) {
                        return (
                          <SSText color="muted" size="sm">
                            PSBT format detected - Cannot display raw
                            transaction view. Transaction will be processed for
                            broadcasting.
                          </SSText>
                        )
                      }

                      try {
                        return <SSTransactionDecoded txHex={rawTx} />
                      } catch {
                        return (
                          <SSText color="muted" size="sm">
                            Unable to decode transaction format. Data will be
                            processed for broadcasting.
                          </SSText>
                        )
                      }
                    })()}
                  </>
                ) : null}
              </SSVStack>
            </SSVStack>
          )}

          {brantaPayees.map((payee) => (
            <SSBrantaPayee key={payee.verifyUrl} payee={payee} />
          ))}

          {manualOriginalPsbt && !signed ? (
            <SSVStack>
              <SSText color="muted" size="sm" center>
                {t('transaction.build.payjoin.manual.hint')}
              </SSText>
              <SSText size="sm" uppercase center>
                {t('transaction.build.payjoin.manual.copyOriginal')}
              </SSText>
              <SSPsbtTransport
                mode="export"
                testIDPrefix="send-payjoin-export"
                psbtBase64={manualOriginalPsbt}
                disabled={manualBusy}
                copyLabel={t('common.copy')}
              />
              <SSText size="sm" uppercase center>
                {t('transaction.build.payjoin.manual.pasteProposal')}
              </SSText>
              <SSPsbtTransport
                mode="import"
                testIDPrefix="send-payjoin-import"
                loading={manualBusy}
                pasteLabel={t('common.paste')}
                onImport={handleImportManualProposal}
              />
              <SSButton
                testID="send-payjoin-skip"
                variant="ghost"
                label={t('transaction.build.payjoin.skip')}
                disabled={manualBusy}
                onPress={skipPayjoinAndSign}
              />
            </SSVStack>
          ) : showPayjoinWait ? (
            <SSVStack>
              <SSButton
                testID="send-payjoin-open-accounts"
                variant="secondary"
                label={t('transaction.build.payjoin.openAccounts')}
                disabled={checkingPayjoin}
                onPress={handleOpenAccounts}
              />
              <SSButton
                testID="send-payjoin-check"
                variant="ghost"
                label={t('transaction.build.payjoin.checkResponse')}
                disabled={!waitingForReceiver}
                loading={checkingPayjoin}
                onPress={handleCheckPayjoinResponse}
              />
              <SSButton
                testID="send-payjoin-skip"
                variant="ghost"
                label={t('transaction.build.payjoin.skip')}
                disabled={checkingPayjoin}
                onPress={skipPayjoinAndSign}
              />
            </SSVStack>
          ) : signingStopped && !signed ? (
            <SSButton
              testID="send-sign-again"
              variant="secondary"
              label={t('sign.transaction')}
              onPress={signOriginalTransaction}
            />
          ) : (
            <SSButton
              testID="send-broadcast"
              variant="secondary"
              label={broadcasted ? t('sent.broadcasted') : t('send.broadcast')}
              disabled={!signed || (!psbt && !signedTx) || broadcasted}
              loading={broadcasting}
              onPress={handleBroadcastTransaction}
            />
          )}
          {signed && (
            <SSButton
              variant="ghost"
              disabled={!canCopySignedTx || broadcasting}
              label={tn('copySignedTx')}
              onPress={handleCopySignedTx}
            />
          )}
          {signed &&
            !isArkBoardFunding &&
            account?.nostr?.autoSync &&
            (psbt?.toBase64() ?? signedTx) && (
              <SSButton
                variant="ghost"
                label={t('account.nostrSync.shareWithGroup')}
                disabled={broadcasting}
                onPress={handleShareWithNostrGroup}
              />
            )}
        </SSVStack>
      </ScrollView>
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
