import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { toast } from 'sonner-native'

import SSAccountPasswordPrompt from '@/components/SSAccountPasswordPrompt'
import SSSeedWordsExport from '@/components/SSSeedWordsExport'
import { useAccountPasswordPrompt } from '@/hooks/useAccountPasswordPrompt'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import type { Account, Key, UnlockedSecret } from '@/types/models/Account'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import type { SecretReveal } from '@/types/ui/secretReveal'
import { resolveKeySecret } from '@/utils/accountSigning'
import { getKeyDisplayName } from '@/utils/key'
import { parseKeyIndex } from '@/utils/seed'
import { wifFromStoredSecret } from '@/utils/wif'

function toReveal(
  key: Key,
  secret: UnlockedSecret,
  network: Account['network']
): SecretReveal {
  if (key.creationType === 'importWif') {
    const wif = wifFromStoredSecret(secret, network)
    return wif ? { status: 'wif', wif } : { status: 'empty' }
  }
  const { mnemonic } = secret
  return mnemonic ? { mnemonic, status: 'mnemonic' } : { status: 'empty' }
}

export default function SeedWordsPage() {
  const { id: accountId, keyIndex } = useLocalSearchParams<
    AccountSearchParams & { keyIndex?: string | string[] }
  >()

  const account = useAccountsStore((state) =>
    state.accounts.find((_account) => _account.id === accountId)
  )

  const keyIndexNum = parseKeyIndex(keyIndex)
  const key = keyIndexNum !== null ? account?.keys[keyIndexNum] : undefined

  if (!account || !key || keyIndexNum === null) {
    return <Redirect href="/" />
  }

  return (
    <SeedWordsContent
      key={`${account.id}:${keyIndexNum}`}
      account={account}
      keyData={key}
      keyIndexNum={keyIndexNum}
    />
  )
}

type SeedWordsContentProps = {
  account: Account
  keyData: Key
  keyIndexNum: number
}

function SeedWordsContent({
  account,
  keyData: key,
  keyIndexNum
}: SeedWordsContentProps) {
  const router = useRouter()
  // The PIN is asked once per visit: account updates (sync progress, labels)
  // must not lock the secret again while it is shown.
  const [reveal, setReveal] = useState<SecretReveal>({ status: 'locked' })
  const passwordPrompt = useAccountPasswordPrompt()
  const keyName = getKeyDisplayName(key, keyIndexNum)
  const title =
    key.creationType === 'importWif'
      ? t('account.seed.viewPrivateKey')
      : t('account.seed.viewSeedWords')

  // After the PIN, a protected account also asks for its password.
  async function handlePinSuccess() {
    setReveal({ status: 'dismissed' })
    try {
      const secret = await resolveKeySecret({
        account,
        keyIndex: keyIndexNum,
        reason: t('accountPassword.reason.export'),
        requestSecrets: passwordPrompt.requestAccountSecrets
      })
      if (!secret) {
        return
      }
      setReveal(toReveal(key, secret, account.network))
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown reason'
      toast.error(`${t('account.seed.unableToDecrypt')}: ${reason}`)
      setReveal({ status: 'dismissed' })
    }
  }

  function handleAskForPin() {
    setReveal({ status: 'locked' })
  }

  function handlePinDismiss() {
    setReveal({ status: 'dismissed' })
  }

  function handleBack() {
    router.back()
  }

  return (
    <SSSeedWordsExport
      heading={keyName}
      keyName={keyName}
      mnemonicWordList={key.mnemonicWordList}
      reveal={reveal}
      title={title}
      onAskForPin={handleAskForPin}
      onBack={handleBack}
      onPinDismiss={handlePinDismiss}
      onPinSuccess={handlePinSuccess}
    >
      <SSAccountPasswordPrompt
        error={passwordPrompt.prompt.error}
        locked={passwordPrompt.prompt.locked}
        onCancel={passwordPrompt.cancel}
        onSubmit={passwordPrompt.submit}
        reason={passwordPrompt.prompt.reason}
        submitting={passwordPrompt.prompt.submitting}
        visible={passwordPrompt.prompt.visible}
      />
    </SSSeedWordsExport>
  )
}
