import { useEffect, useEffectEvent, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import {
  buildPsbtWithRpcOrBdkWallet,
  hasInputsMissingFromWallet,
  ownsAnyScript
} from '@/api/bdk'
import { PRE_BUILD_SYNC_TIMEOUT_MS } from '@/constants/sync'
import useGetAccountWallet from '@/hooks/useGetAccountWallet'
import useSyncAccountWithWallet from '@/hooks/useSyncAccountWithWallet'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'
import type { PsbtBuildStatus } from '@/types/models/Psbt'
import type { Utxo } from '@/types/models/Utxo'
import type { Message, Notice } from '@/types/ui/notice'
import { isAccountSyncing } from '@/utils/accountSyncRuns'
import { psbtPaysVerifiedPayees } from '@/utils/brantaBinding'
import {
  createMockPsbt,
  createPlaceholderTransactionId,
  extractTransactionDataFromPSBT,
  extractTransactionDataFromPSBTEnhanced,
  generateTransactionId,
  getPsbtExtractionNotice
} from '@/utils/psbt'
import type { ExtractedTransactionData } from '@/utils/psbt'
import { withTimeout } from '@/utils/time'
import {
  findFirstInvalidOutputAddress,
  mapBuildTransactionError
} from '@/utils/transaction'

type PreviewBuildRun = { isCancelled: boolean }

type UseTransactionPsbtParams = {
  account: Account | undefined
  accountId: Account['id']
  importedPsbtBase64: string | undefined
  onNotice: (notice: Notice) => void
}

function getInvalidAddressMessage(address: string): Message {
  return {
    key: 'transaction.preview.invalidAddressFormat',
    params: { address }
  }
}

export function useTransactionPsbt({
  account,
  accountId,
  importedPsbtBase64,
  onNotice
}: UseTransactionPsbtParams) {
  const [
    inputs,
    outputs,
    fee,
    rbf,
    isPsbtPrebuilt,
    replacesTxid,
    setPsbt,
    txBuilderResult,
    setSignedTx,
    addInput,
    addOutput,
    setFee,
    setRbf,
    clearTransaction,
    clearPsbt
  ] = useTransactionBuilderStore(
    useShallow((state) => [
      state.inputs,
      state.outputs,
      state.fee,
      state.rbf,
      state.isPsbtPrebuilt,
      state.replacesTxid,
      state.setPsbt,
      state.psbt,
      state.setSignedTx,
      state.addInput,
      state.addOutput,
      state.setFee,
      state.setRbf,
      state.clearTransaction,
      state.clearPsbt
    ])
  )
  const wallet = useGetAccountWallet(accountId)
  const updateAccount = useAccountsStore((state) => state.updateAccount)
  const { syncAccountWithWallet } = useSyncAccountWithWallet()
  const network = useBlockchainStore((state) => state.selectedNetwork)
  const { config, server } = useBlockchainStore(
    (state) => state.configs[state.selectedNetwork]
  )

  const [transactionId, setTransactionId] = useState('')
  const [isLoadingPSBT, setIsLoadingPSBT] = useState(false)
  const [psbtBuildStatus, setPsbtBuildStatus] =
    useState<PsbtBuildStatus>('idle')
  const [psbtBuildError, setPsbtBuildError] = useState<Message | null>(null)
  const [isDustError, setIsDustError] = useState(false)

  function addExtractedPsbtDataToBuilder(
    extractedData: ExtractedTransactionData
  ) {
    for (const input of extractedData.inputs) {
      addInput({
        addressTo: input.address,
        keychain: input.keychain || 'external',
        label: input.label,
        script: Buffer.from(input.script, 'hex').toJSON().data,
        txid: input.txid,
        value: input.value,
        vout: input.vout
      })
    }

    for (const output of extractedData.outputs) {
      addOutput({
        amount: output.value,
        label: output.label || '',
        to: output.address
      })
    }

    if (extractedData.fee) {
      setFee(extractedData.fee)
    }

    setRbf(true)
  }

  function importPsbtWithoutAccountContext(psbtBase64: string) {
    const extractedData = extractTransactionDataFromPSBT(psbtBase64, network)
    if (extractedData) {
      addExtractedPsbtDataToBuilder(extractedData)
    }
    const txid = generateTransactionId(psbtBase64)
    setTransactionId(txid)
    const mockResult = createMockPsbt(psbtBase64, txid, extractedData?.fee ?? 0)
    setPsbt(mockResult)
    setIsLoadingPSBT(false)
  }

  function importPsbtWithoutAccountContextAndNotify(
    psbtBase64: string,
    successNoticeKey: string
  ) {
    try {
      importPsbtWithoutAccountContext(psbtBase64)
      onNotice({ key: successNoticeKey, type: 'info' })
    } catch {
      setIsLoadingPSBT(false)
      onNotice({ key: 'common.error.processPSBT', type: 'error' })
      setTransactionId(createPlaceholderTransactionId('ERROR'))
    }
  }

  function extractAccountPsbtDataOrWarn(
    psbtBase64: string,
    accountData: NonNullable<typeof account>
  ) {
    try {
      const extractedData = extractTransactionDataFromPSBTEnhanced(
        psbtBase64,
        accountData
      )
      if (!extractedData) {
        onNotice({
          key: 'transaction.preview.psbtNotMatchAccount',
          type: 'warning'
        })
      }
      return extractedData
    } catch (error) {
      onNotice(getPsbtExtractionNotice(error))
      return null
    }
  }

  // An input without its previous output has no script to compare.
  function warnAboutForeignInputs(extractedData: ExtractedTransactionData) {
    const scripts = extractedData.inputs.map((input) => input.script)
    if (
      !wallet ||
      scripts.some((script) => !script) ||
      ownsAnyScript(wallet, scripts)
    ) {
      return
    }
    onNotice({
      key: 'transaction.preview.psbtOfOtherAccount',
      type: 'warning'
    })
  }

  function importPsbtWithAccount(
    psbtBase64: string,
    accountData: NonNullable<typeof account>
  ) {
    const extractedData = extractAccountPsbtDataOrWarn(psbtBase64, accountData)
    if (!extractedData) {
      importPsbtWithoutAccountContextAndNotify(
        psbtBase64,
        'transaction.preview.psbtLoadedBasic'
      )
      return
    }

    warnAboutForeignInputs(extractedData)
    addExtractedPsbtDataToBuilder(extractedData)
    const txid = generateTransactionId(psbtBase64)
    setTransactionId(txid)
    setPsbt(createMockPsbt(psbtBase64, txid, extractedData.fee))
    setIsLoadingPSBT(false)
  }

  const importPsbtWithLatestAccount = useEffectEvent((psbtBase64: string) => {
    setIsLoadingPSBT(true)
    clearTransaction()
    setSignedTx('')

    if (!account) {
      importPsbtWithoutAccountContextAndNotify(
        psbtBase64,
        'transaction.preview.psbtLoadedLimited'
      )
      return
    }
    importPsbtWithAccount(psbtBase64, account)
  })

  const loadedAccountIdToReimportOn = account?.id
  useEffect(() => {
    if (!importedPsbtBase64) {
      return
    }
    importPsbtWithLatestAccount(importedPsbtBase64)
  }, [importedPsbtBase64, loadedAccountIdToReimportOn])

  // Stores the result even when the preview stopped waiting for it: only the
  // caller of a sync writes it, so the account would otherwise stay "syncing".
  async function syncAndStoreAccount(
    accountToSync: Account,
    loadedWallet: NonNullable<typeof wallet>
  ) {
    const synced = await syncAccountWithWallet(
      accountToSync,
      loadedWallet,
      false,
      true
    )
    if (synced) {
      updateAccount(synced)
    }
  }

  // The change of a send broadcast moments ago can be picked before the BDK
  // wallet has synced its transaction. Skip for manual mode, accounts that
  // have not finished syncing, or an already-running sync so preview does not
  // hang on a full scan; BDK then builds or reports the missing UTXO.
  async function syncWalletForMissingInputs(
    loadedWallet: NonNullable<typeof wallet>,
    inputArray: Utxo[]
  ) {
    if (
      !account ||
      config.connectionMode === 'manual' ||
      account.syncStatus !== 'synced' ||
      isAccountSyncing(account.id) ||
      !hasInputsMissingFromWallet(loadedWallet, server, account, inputArray)
    ) {
      return
    }
    try {
      await withTimeout(
        syncAndStoreAccount(account, loadedWallet),
        PRE_BUILD_SYNC_TIMEOUT_MS
      )
    } catch {
      // Timed out waiting for the catch-up sync; proceed so BDK can build or
      // report the missing UTXO instead of hanging on "Building transaction…".
    }
  }

  function failBuild(message: Message) {
    setPsbtBuildStatus('error')
    setPsbtBuildError(message)
  }

  function markExistingPsbtAsBuilt() {
    setPsbtBuildStatus('idle')
    setPsbtBuildError(null)
    const importedTxid = txBuilderResult?.txid()
    if (importedTxid) {
      setTransactionId(importedTxid)
    }
  }

  const buildPreviewPsbtFromBuilderState = useEffectEvent(
    async (buildRun: PreviewBuildRun) => {
      if (importedPsbtBase64 || isPsbtPrebuilt) {
        markExistingPsbtAsBuilt()
        return
      }

      clearPsbt()
      setTransactionId('')
      setPsbtBuildStatus('building')
      setPsbtBuildError(null)

      if (!wallet) {
        failBuild({ key: 'transaction.error.previewMissingWallet' })
        onNotice({ key: 'error.notFound.wallet', type: 'error' })
        return
      }
      if (inputs.size === 0) {
        failBuild({ key: 'transaction.error.previewMissingInputs' })
        return
      }
      if (outputs.length === 0) {
        failBuild({ key: 'transaction.error.previewMissingOutputs' })
        return
      }
      // The inputs are spent by the transaction being replaced, so only
      // BDK's replace-by-fee can build it again.
      if (replacesTxid) {
        failBuild({ key: 'transaction.feeReplacement.error.rebuild' })
        return
      }

      const invalidAddress =
        account && findFirstInvalidOutputAddress(outputs, account.network)
      if (invalidAddress) {
        const message = getInvalidAddressMessage(invalidAddress)
        failBuild(message)
        onNotice({ ...message, type: 'error' })
        return
      }
      const payingNetwork = account?.network ?? network

      try {
        const inputArray = [...inputs.values()]
        const outputArray = [...outputs.values()]

        await syncWalletForMissingInputs(wallet, inputArray)
        if (buildRun.isCancelled) {
          return
        }

        const transaction = await buildPsbtWithRpcOrBdkWallet(
          wallet,
          server,
          account,
          {
            fee,
            inputs: inputArray,
            options: { rbf },
            outputs: outputArray
          }
        )

        if (buildRun.isCancelled) {
          return
        }

        if (
          !psbtPaysVerifiedPayees(
            transaction.toBase64(),
            outputArray,
            payingNetwork
          )
        ) {
          const message = { key: 'settings.branta.mismatch' }
          failBuild(message)
          onNotice({ ...message, type: 'error' })
          return
        }

        setTransactionId(transaction.txid())
        setPsbt(transaction)
        setPsbtBuildStatus('idle')
        setPsbtBuildError(null)
        setIsDustError(false)
      } catch (error) {
        if (buildRun.isCancelled) {
          return
        }

        const { isDust, message, notice } = mapBuildTransactionError(error)
        setPsbtBuildStatus('error')
        setPsbtBuildError(message)
        setIsDustError(isDust)
        if (notice) {
          onNotice(notice)
        }
      }
    }
  )

  useEffect(() => {
    const buildRun: PreviewBuildRun = { isCancelled: false }
    void buildPreviewPsbtFromBuilderState(buildRun)
    return () => {
      buildRun.isCancelled = true
    }
  }, [
    wallet,
    inputs,
    outputs,
    fee,
    rbf,
    network,
    importedPsbtBase64,
    isPsbtPrebuilt,
    replacesTxid
  ])

  const reportInvalidOutputAddress = useEffectEvent((address: string) => {
    onNotice({ ...getInvalidAddressMessage(address), type: 'error' })
  })

  const accountNetwork = account?.network
  useEffect(() => {
    if (!accountNetwork || !txBuilderResult) {
      return
    }
    const invalidAddress = findFirstInvalidOutputAddress(
      outputs,
      accountNetwork
    )
    if (invalidAddress) {
      reportInvalidOutputAddress(invalidAddress)
    }
  }, [accountNetwork, outputs, txBuilderResult])

  const psbtBase64 = txBuilderResult?.toBase64()
  const serializedPsbt = psbtBase64
    ? Buffer.from(psbtBase64, 'base64').toString('hex')
    : ''

  return {
    isDustError,
    isLoadingPSBT,
    psbtBuildError,
    psbtBuildStatus,
    serializedPsbt,
    transactionId
  }
}
