import { Psbt } from 'react-native-bdk-sdk'
import type { BdkWallet, PsbtLike } from 'react-native-bdk-sdk'

import { signTransaction, signTransactionWithSecret } from '@/api/bdk'
import type { Account, UnlockedSecret } from '@/types/models/Account'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'
import { decryptAccountKeySecret } from '@/utils/decryption'

type SecretsRequest = (
  account: Pick<Account, 'id' | 'keys'>,
  reason: string
) => Promise<UnlockedSecret[] | null>

type AccountSigningParams = {
  account: Account
  psbt: PsbtLike
  reason: string
  requestSecrets: SecretsRequest
  wallet: BdkWallet
}

type SigningOutcome = 'cancelled' | 'finalized' | 'incomplete'

type SignedTransactionResult =
  | { status: 'cancelled' | 'failed' }
  | { hex: string; psbt: Psbt; psbtBase64: string; status: 'signed' }

function toSigningOutcome(isFinalized: boolean): SigningOutcome {
  return isFinalized ? 'finalized' : 'incomplete'
}

/**
 * Signs with the loaded wallet, or for a protected account with the secret
 * the password unlocks, asked for this signature only. The outcome is
 * 'incomplete' while an input still misses a signature.
 */
async function signAccountPsbt(
  params: AccountSigningParams
): Promise<SigningOutcome> {
  const { account, psbt, reason, requestSecrets, wallet } = params
  if (!account.passwordProtected) {
    return toSigningOutcome(signTransaction(psbt, wallet))
  }
  const secrets = await requestSecrets(account, reason)
  if (!secrets) {
    return 'cancelled'
  }
  const [key] = account.keys
  const isFinalized = await signTransactionWithSecret(
    psbt,
    wallet,
    { ...key, secret: secrets[0] },
    appNetworkToBdkNetwork(account.network)
  )
  return toSigningOutcome(isFinalized)
}

/**
 * Signs a PSBT into a transaction ready to broadcast. It takes the PSBT as
 * text because an imported one is held as a stand-in that BDK cannot sign.
 */
async function signAccountTransaction({
  psbtBase64,
  ...params
}: Omit<AccountSigningParams, 'psbt'> & {
  psbtBase64: string
}): Promise<SignedTransactionResult> {
  try {
    const psbt = new Psbt(psbtBase64)
    const outcome = await signAccountPsbt({ ...params, psbt })
    if (outcome !== 'finalized') {
      return { status: outcome === 'cancelled' ? 'cancelled' : 'failed' }
    }
    return {
      hex: psbt.extractTxHex(),
      psbt,
      psbtBase64: psbt.toBase64(),
      status: 'signed'
    }
  } catch {
    return { status: 'failed' }
  }
}

/**
 * A key's full secret for a reveal or export: the PIN-decrypted one, or for a
 * key locked under the account password the one the prompt unlocks. Null
 * when the user cancels.
 */
async function resolveKeySecret(params: {
  account: Pick<Account, 'id' | 'keys' | 'passwordProtected'>
  keyIndex: number
  reason: string
  requestSecrets: SecretsRequest
}): Promise<UnlockedSecret | null> {
  const { account, keyIndex, reason, requestSecrets } = params
  if (account.passwordProtected) {
    const secrets = await requestSecrets(account, reason)
    return secrets?.[keyIndex] ?? null
  }
  const secret = await decryptAccountKeySecret(account.id, keyIndex)
  if (!secret.locked) {
    return secret
  }
  const secrets = await requestSecrets(account, reason)
  return secrets?.[keyIndex] ?? null
}

export {
  resolveKeySecret,
  type SecretsRequest,
  signAccountPsbt,
  signAccountTransaction
}
