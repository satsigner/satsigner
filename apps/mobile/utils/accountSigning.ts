import type { BdkWallet, PsbtLike } from 'react-native-bdk-sdk'

import { signTransaction, signTransactionWithSecret } from '@/api/bdk'
import type { Account, UnlockedSecret } from '@/types/models/Account'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'
import { decryptAccountKeySecret } from '@/utils/decryption'

type SecretsRequest = (
  account: Pick<Account, 'id' | 'keys'>,
  reason: string
) => Promise<UnlockedSecret[] | null>

/**
 * Signs with the loaded wallet, or for a protected account with the secret
 * the password unlocks, asked for this signature only. Resolves false when
 * the user cancels the prompt.
 */
async function signAccountPsbt(params: {
  account: Account
  psbt: PsbtLike
  reason: string
  requestSecrets: SecretsRequest
  wallet: BdkWallet
}): Promise<boolean> {
  const { account, psbt, reason, requestSecrets, wallet } = params
  if (!account.passwordProtected) {
    signTransaction(psbt, wallet)
    return true
  }
  const secrets = await requestSecrets(account, reason)
  if (!secrets) {
    return false
  }
  const [key] = account.keys
  await signTransactionWithSecret(
    psbt,
    wallet,
    { ...key, secret: secrets[0] },
    appNetworkToBdkNetwork(account.network)
  )
  return true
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

export { resolveKeySecret, type SecretsRequest, signAccountPsbt }
