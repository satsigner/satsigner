import { hex } from '@scure/base'
import * as bitcoinjs from 'bitcoinjs-lib'
import { useRouter } from 'expo-router'
import { Psbt } from 'react-native-bdk-sdk'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { useAccountKeyFingerprintsLoader } from '@/hooks/useAccountKeyFingerprints'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { getKeyFingerprint } from '@/utils/account'
import { parseNostrTransaction } from '@/utils/nostr'
import {
  extractIndividualSignedPsbts,
  extractOriginalPsbt,
  extractTransactionDataFromPSBTEnhanced,
  extractTransactionIdFromPSBT,
  findDerivedPublicKey,
  findMatchingAccount,
  getCollectedSignerPubkeys
} from '@/utils/psbt'
import type { TransactionData } from '@/utils/psbt'

export function useNostrSignFlow() {
  const router = useRouter()
  const accounts = useAccountsStore((state) => state.accounts)
  const ensureKeyFingerprints = useAccountKeyFingerprintsLoader(accounts)
  const [
    discardDraft,
    setAccountId,
    addInput,
    addOutput,
    setFee,
    setRbf,
    setPrebuiltPsbt,
    setSignedPsbts
  ] = useTransactionBuilderStore(
    useShallow((s) => [
      s.discardDraft,
      s.setAccountId,
      s.addInput,
      s.addOutput,
      s.setFee,
      s.setRbf,
      s.setPrebuiltPsbt,
      s.setSignedPsbts
    ])
  )

  async function handleGoToSignFlow(transactionData: TransactionData) {
    const originalPsbt = extractOriginalPsbt(transactionData.combinedPsbt)

    const accountMatch = findMatchingAccount(
      originalPsbt,
      accounts,
      await ensureKeyFingerprints()
    )

    if (!accountMatch) {
      toast.error(t('common.error.transactionDataNotFound'))
      return false
    }

    let extractedData = null
    if (originalPsbt && accountMatch.account) {
      try {
        extractedData = extractTransactionDataFromPSBTEnhanced(
          originalPsbt,
          accountMatch.account
        )
      } catch {
        extractedData = null
      }
    }

    const inputs = extractedData?.inputs || []
    const outputs = extractedData?.outputs || []
    const fee = extractedData?.fee || 0

    const _sent = outputs.reduce((acc, output) => acc + output.value, 0)
    const _received = inputs.reduce((acc, input) => acc + (input.value || 0), 0)

    const extractedTxid = extractTransactionIdFromPSBT(originalPsbt)
    if (!extractedTxid) {
      toast.error(t('account.nostrSync.devicesGroupChat.invalidPsbt'))
      return false
    }

    const derivedSignedPsbts = extractIndividualSignedPsbts(
      transactionData.combinedPsbt,
      originalPsbt
    )

    let finalSignedPsbts = derivedSignedPsbts
    if (accountMatch.account.policyType === 'multisig') {
      const remappedPsbts: Record<number, string> = {}
      const signerPubkeys = [
        ...getCollectedSignerPubkeys(transactionData.combinedPsbt)
      ]

      const cosignerPubkeys = await Promise.all(
        accountMatch.account.keys.map(async (key) => {
          const secretFingerprint = await getKeyFingerprint(key)
          return findDerivedPublicKey(
            bitcoinjs.Psbt.fromBase64(originalPsbt),
            secretFingerprint
          )
        })
      )

      const pubkeyToCosignerIndexMap = new Map<string, number>()
      for (const [index, pubkey] of cosignerPubkeys.entries()) {
        if (!pubkey) {
          continue
        }
        pubkeyToCosignerIndexMap.set(pubkey, index)
      }

      for (const [key, psbt] of Object.entries(derivedSignedPsbts)) {
        const index = Number.parseInt(key, 10)
        const signerPubkey = signerPubkeys[index]
        if (!signerPubkey) {
          continue
        }
        const cosignerIndex = pubkeyToCosignerIndexMap.get(signerPubkey)
        if (cosignerIndex === undefined) {
          continue
        }
        remappedPsbts[cosignerIndex] = psbt
      }
      finalSignedPsbts = remappedPsbts
    }

    // The draft is replaced only once the shared PSBT checked out: a bad one
    // must leave the user's current draft as it was. The builder has to be on
    // the account before it is filled, or opening the sign flow loads the
    // account's own (now empty) draft over it.
    discardDraft(accountMatch.account.id)
    setAccountId(accountMatch.account.id)
    for (const input of inputs) {
      addInput({
        ...input,
        keychain: input.keychain || 'external',
        script: [...hex.decode(input.script)]
      })
    }

    for (const output of outputs) {
      addOutput({
        amount: output.value,
        label: output.label || '',
        to: output.address
      })
    }

    if (fee) {
      setFee(fee)
    }

    setRbf(true)

    const signedPsbtsMap = new Map<number, string>()
    for (const [key, value] of Object.entries(finalSignedPsbts)) {
      signedPsbtsMap.set(Number.parseInt(key, 10), value)
    }
    setSignedPsbts(signedPsbtsMap)

    // Building it again would give another transaction, which the signatures
    // already collected do not fit.
    setPrebuiltPsbt(new Psbt(originalPsbt))

    router.replace(
      `/signer/bitcoin/account/${accountMatch.account.id}/signAndSend/previewTransaction`
    )

    toast.success(
      t('transaction.openingInAccount', {
        accountName: accountMatch.account.name
      })
    )
    return true
  }

  async function goToSignFlowOrReport(messageContent: string) {
    try {
      const transactionData = parseNostrTransaction(messageContent)
      if (!transactionData) {
        toast.error(t('common.error.transactionDataParseFailed'))
        return
      }
      await handleGoToSignFlow(transactionData)
    } catch {
      toast.error(t('common.error.openSignFlowFailed'))
    }
  }

  /** Opens the sign flow for the PSBT a chat message carries. */
  function openMessageSignFlow(messageContent: string) {
    void goToSignFlowOrReport(messageContent)
  }

  function openLinkedTransaction(accountId: string, txId: string) {
    router.push(`/signer/bitcoin/account/${accountId}/transaction/${txId}`)
  }

  return { openLinkedTransaction, openMessageSignFlow }
}
