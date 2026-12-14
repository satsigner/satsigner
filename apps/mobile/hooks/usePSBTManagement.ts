import * as bitcoinjs from 'bitcoinjs-lib'
import { useCallback, useState } from 'react'
import type { PsbtLike } from 'react-native-bdk-sdk'
import { toast } from 'sonner-native'

import { t } from '@/locales'
import type { Account, Key } from '@/types/models/Account'
import { isSecretLocked } from '@/utils/accountPasswordEnvelope'
import type { SecretsRequest } from '@/utils/accountSigning'
import { getMultisigScriptTypeFromScriptVersion } from '@/utils/bitcoin'
import { signPSBTWithSeed } from '@/utils/psbt'

type SigningAccount = Pick<Account, 'id' | 'keys' | 'passwordProtected'>

type UsePSBTManagementParams = {
  psbt: PsbtLike | null | undefined
  account?: SigningAccount
  decryptedKeys: Key[]
  /** Asks for the account password; absent, a locked key cannot sign here. */
  requestSecrets?: SecretsRequest
}

/**
 * The cosigner's secret to sign with: the decrypted one, or for a protected
 * account the one the password prompt unlocks, for this signature only. An
 * unlocked vault already decrypts its keys, so the account flag decides.
 * Null when the user cancels.
 */
async function resolveCosignerSecret(
  cosignerKey: Key,
  index: number,
  account: SigningAccount | undefined,
  requestSecrets: SecretsRequest | undefined
): Promise<Key['secret'] | null> {
  const { secret } = cosignerKey
  if (!account?.passwordProtected && !isSecretLocked(secret)) {
    return secret
  }
  if (!account || !requestSecrets) {
    return null
  }
  const secrets = await requestSecrets(
    account,
    t('accountPassword.reason.sign')
  )
  return secrets?.[index] ?? null
}

export function usePSBTManagement({
  psbt: txBuilderPsbt,
  account,
  decryptedKeys,
  requestSecrets
}: UsePSBTManagementParams) {
  const [signedPsbt, setSignedPsbt] = useState('')
  const [signedPsbts, setSignedPsbts] = useState<Map<number, string>>(new Map())

  const convertPsbtToFinalTransaction = useCallback(
    (psbtHex: string): string => {
      const originalPsbtBase64 = txBuilderPsbt?.toBase64()
      let psbt: bitcoinjs.Psbt | undefined

      if (originalPsbtBase64) {
        // A transaction is under review: the supplied PSBT must correspond
        // to it. combine() enforces identical unsigned transactions and
        // throws on a mismatch — never fall back to finalizing a foreign
        // PSBT standalone, or an attacker could substitute what gets
        // broadcast for what the user reviewed.
        let combinedPsbt: bitcoinjs.Psbt
        try {
          const signedPsbtBase64 = Buffer.from(psbtHex, 'hex').toString(
            'base64'
          )
          const originalPsbt = bitcoinjs.Psbt.fromBase64(originalPsbtBase64)
          const signedPsbt = bitcoinjs.Psbt.fromBase64(signedPsbtBase64)
          combinedPsbt = originalPsbt.combine(signedPsbt)
        } catch {
          throw new Error(
            'The supplied PSBT does not match the transaction under review'
          )
        }
        try {
          combinedPsbt.finalizeAllInputs()
          const tx = combinedPsbt.extractTransaction()
          const finalTxHex = tx.toHex().toUpperCase()
          return finalTxHex
        } catch {
          // Not fully signed yet (e.g. a cosigner's partial signature in a
          // multisig flow): the combined PSBT provably shares the unsigned
          // transaction under review, so returning it for further combining
          // is safe.
          return combinedPsbt.toBase64()
        }
      }

      // No original PSBT (watch-only broadcast of an externally built and
      // signed PSBT): standalone processing is the only option.
      try {
        psbt = bitcoinjs.Psbt.fromHex(psbtHex)
      } catch {
        return psbtHex
      }

      let needsFinalization = false
      const inputDetails = []
      for (let i = 0; i < psbt.data.inputs.length; i += 1) {
        const input = psbt.data.inputs[i]
        const hasFinalScriptSig = !!input.finalScriptSig
        const hasFinalScriptWitness = !!input.finalScriptWitness
        const hasWitnessScript = !!input.witnessScript
        const hasRedeemScript = !!input.redeemScript
        const hasPartialSigs = input.partialSig && input.partialSig.length > 0

        inputDetails.push({
          hasFinalScriptSig,
          hasFinalScriptWitness,
          hasPartialSigs,
          hasRedeemScript,
          hasWitnessScript,
          index: i,
          partialSigCount: input.partialSig?.length || 0
        })

        if (!hasFinalScriptSig && !hasFinalScriptWitness) {
          needsFinalization = true
        }
      }

      if (needsFinalization) {
        try {
          psbt.finalizeAllInputs()
        } catch {
          /* silently ignored */
        }
      }

      try {
        const tx = psbt.extractTransaction()
        const finalTxHex = tx.toHex().toUpperCase()
        return finalTxHex
      } catch {
        return psbtHex
      }
    },
    [txBuilderPsbt]
  )

  const updateSignedPsbt = useCallback((index: number, psbt: string) => {
    if (index === -1) {
      setSignedPsbt(psbt)
    } else {
      setSignedPsbts((prev) => new Map([...prev, [index, psbt]]))
    }
  }, [])

  const handleSignWithLocalKey = useCallback(
    async (index: number) => {
      const cosignerKey = decryptedKeys[index]
      if (!cosignerKey?.secret) {
        toast.error('No decrypted key found for this cosigner')
        return
      }

      const secret = await resolveCosignerSecret(
        cosignerKey,
        index,
        account,
        requestSecrets
      )
      if (!secret) {
        return
      }
      if (typeof secret === 'string' || !secret.mnemonic) {
        toast.error('No mnemonic found for this cosigner')
        return
      }

      const originalPsbtBase64 = txBuilderPsbt?.toBase64()
      if (!originalPsbtBase64) {
        toast.error('No original PSBT found')
        return
      }

      const scriptVersion = cosignerKey.scriptVersion || 'P2WSH'
      const scriptType = getMultisigScriptTypeFromScriptVersion(scriptVersion)

      const signingResult = signPSBTWithSeed(
        originalPsbtBase64,
        secret.mnemonic,
        scriptType
      )

      if (signingResult.success && signingResult.signedPSBT) {
        updateSignedPsbt(index, signingResult.signedPSBT)

        toast.success(`PSBT signed successfully for cosigner ${index + 1}`)
      } else {
        toast.error(`Failed to sign PSBT: ${signingResult.error}`)
      }
    },
    [account, decryptedKeys, requestSecrets, txBuilderPsbt, updateSignedPsbt]
  )

  const handleSignWithSeedQR = useCallback(
    (index: number, mnemonic: string) => {
      const cosignerKey = account?.keys?.[index]
      if (!cosignerKey) {
        toast.error('No key found for this cosigner')
        return
      }

      const originalPsbtBase64 = txBuilderPsbt?.toBase64()
      if (!originalPsbtBase64) {
        toast.error('No original PSBT found')
        return
      }

      const scriptVersion = cosignerKey.scriptVersion || 'P2WSH'
      const scriptType = getMultisigScriptTypeFromScriptVersion(scriptVersion)

      const signingResult = signPSBTWithSeed(
        originalPsbtBase64,
        mnemonic,
        scriptType
      )

      if (signingResult.success && signingResult.signedPSBT) {
        updateSignedPsbt(index, signingResult.signedPSBT)

        toast.success(
          `PSBT signed successfully with scanned seed for cosigner ${index + 1}`
        )
      } else {
        toast.error(`Failed to sign PSBT: ${signingResult.error}`)
      }
    },
    [account, txBuilderPsbt, updateSignedPsbt]
  )

  return {
    convertPsbtToFinalTransaction,
    handleSignWithLocalKey,
    handleSignWithSeedQR,
    setSignedPsbt,
    setSignedPsbts,
    signedPsbt,
    signedPsbts,
    updateSignedPsbt
  }
}
