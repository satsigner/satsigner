import { useState } from 'react'

import SSButton from '@/components/SSButton'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSFormLayout from '@/layouts/SSFormLayout'
import { t } from '@/locales'
import type { Bip38DecryptFailure, Bip38UnlockedWif } from '@/types/bips/38'
import type { Network } from '@/types/settings/blockchain'
import { unlockBip38Wif } from '@/utils/wif'

type SSBip38UnlockProps = {
  encryptedKey: string
  network: Network
  onUnlock: (unlocked: Bip38UnlockedWif) => void
}

function unlockErrorText(reason: Bip38DecryptFailure) {
  if (reason === 'wrongPassphrase') {
    return t('account.import.wif.bip38WrongPassphrase')
  }
  return t('account.import.wif.invalid')
}

function SSBip38Unlock({
  encryptedKey,
  network,
  onUnlock
}: SSBip38UnlockProps) {
  const [passphrase, setPassphrase] = useState('')
  const [error, setError] = useState('')
  const [decrypting, setDecrypting] = useState(false)

  function handleChangePassphrase(text: string) {
    setPassphrase(text)
    setError('')
  }

  async function handleUnlock() {
    if (decrypting) {
      return
    }
    setDecrypting(true)
    setError('')
    const result = await unlockBip38Wif(
      encryptedKey,
      passphrase,
      network
    ).catch(() => null)
    setDecrypting(false)
    if (!result) {
      setError(t('account.import.wif.bip38Failed'))
      return
    }
    if (!result.ok) {
      setError(unlockErrorText(result.reason))
      return
    }
    setPassphrase('')
    onUnlock(result)
  }

  return (
    <SSFormLayout.Item>
      <SSFormLayout.Label label={t('account.import.wif.bip38Passphrase')} />
      <SSText color="muted" size="sm">
        {t('account.import.wif.bip38Detected')}
      </SSText>
      <SSTextInput
        value={passphrase}
        onChangeText={handleChangePassphrase}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        status={error ? 'invalid' : undefined}
        error={error}
      />
      <SSButton
        label={
          decrypting
            ? t('account.import.wif.bip38Unlocking')
            : t('account.import.wif.bip38Unlock')
        }
        variant="secondary"
        loading={decrypting}
        disabled={decrypting}
        onPress={handleUnlock}
      />
    </SSFormLayout.Item>
  )
}

export default SSBip38Unlock
