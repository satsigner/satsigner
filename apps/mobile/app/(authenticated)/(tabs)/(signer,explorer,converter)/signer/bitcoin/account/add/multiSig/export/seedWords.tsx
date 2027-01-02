import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSSeedWordsExport from '@/components/SSSeedWordsExport'
import { t } from '@/locales'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import type { Key } from '@/types/models/Account'
import type { SecretReveal } from '@/types/ui/secretReveal'
import { decryptAccountKeySecret, decryptKeySecret } from '@/utils/decryption'
import { getKeyDisplayName } from '@/utils/key'
import { parseKeyIndex } from '@/utils/seed'

// A key still holding its plaintext seed (before the account is created)
// needs no PIN at all.
function getInitialReveal(key: Key): SecretReveal {
  if (typeof key.secret === 'object' && key.secret.mnemonic) {
    return { mnemonic: key.secret.mnemonic, status: 'mnemonic' }
  }
  return { status: 'locked' }
}

// Keys in the builder are never password protected: a password is set on
// an account after it is created.
async function revealMnemonic(
  accountId: string,
  key: Key
): Promise<SecretReveal> {
  const { mnemonic } = key.secret
    ? await decryptKeySecret(key)
    : await decryptAccountKeySecret(accountId, key.index)
  return mnemonic ? { mnemonic, status: 'mnemonic' } : { status: 'empty' }
}

export default function SeedWordsPage() {
  const { keyIndex } = useLocalSearchParams<{ keyIndex?: string | string[] }>()

  const [getAccountData] = useAccountBuilderStore(
    useShallow((state) => [state.getAccountData])
  )

  const keyIndexNum = parseKeyIndex(keyIndex)
  const accountData = getAccountData()
  const key = keyIndexNum !== null ? accountData?.keys[keyIndexNum] : undefined

  if (!accountData || !key || keyIndexNum === null) {
    return <Redirect href="/" />
  }

  return (
    <MultiSigSeedWordsContent
      key={keyIndexNum}
      accountId={accountData.id}
      keyData={key}
      keyIndexNum={keyIndexNum}
    />
  )
}

type MultiSigSeedWordsContentProps = {
  accountId: string
  keyData: Key
  keyIndexNum: number
}

function MultiSigSeedWordsContent({
  accountId,
  keyData: key,
  keyIndexNum
}: MultiSigSeedWordsContentProps) {
  const router = useRouter()
  const [reveal, setReveal] = useState(() => getInitialReveal(key))

  async function handlePinSuccess() {
    try {
      setReveal(await revealMnemonic(accountId, key))
    } catch {
      toast.error(t('account.seed.unableToDecrypt'))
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
      keyName={getKeyDisplayName(key, keyIndexNum)}
      mnemonicWordList={key.mnemonicWordList}
      reveal={reveal}
      title={t('account.seed.viewSeedWords')}
      onAskForPin={handleAskForPin}
      onBack={handleBack}
      onPinDismiss={handlePinDismiss}
      onPinSuccess={handlePinSuccess}
    />
  )
}
