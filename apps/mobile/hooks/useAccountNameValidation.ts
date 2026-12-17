import { useState } from 'react'

import type { SSTextInputProps } from '@/components/SSTextInput'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import type { Account } from '@/types/models/Account'
import { InvalidInputError } from '@/utils/errors'

type AccountNameValidationParams = {
  name?: Account['name']
  network?: Account['network']
}

function useAccountNameValidation({
  name = '',
  network = 'bitcoin'
}: AccountNameValidationParams) {
  const accounts = useAccountsStore((state) => state.accounts)
  const currentNetworkAccounts = accounts.filter(
    (account) => account.network === network
  )

  const [localAccountName, setLocalAccountName] = useState(name)
  const [isValidName, setIsValidName] = useState<SSTextInputProps['status']>()
  const [isPseudoDuplicatedName, setIsPseudoDuplicatedName] = useState(false) // pseudo-duplicate name = wallet of other network has same name

  function validateName(text: string) {
    const name = text.trim()
    if (name === '') {
      setIsValidName(undefined)
      return
    }
    const duplicated = currentNetworkAccounts.some(
      (account: Account) => account.name.trim() === name
    )
    setIsValidName(duplicated ? 'invalid' : 'valid')
    const pseudoDuplicated = accounts.some(
      (otherAccount: Account) =>
        otherAccount.network !== network && otherAccount.name.trim() === name
    )
    setIsPseudoDuplicatedName(pseudoDuplicated)
  }

  function handleSetAccountName(text: string) {
    setLocalAccountName(text)
    validateName(text)
  }

  const accountName = localAccountName.trim()

  function requireValidAccountName() {
    if (!accountName) {
      throw new InvalidInputError(t('error.require.name'))
    }
    if (isValidName !== 'valid') {
      throw new InvalidInputError(t('account.error.nameDuplicated'))
    }
    return accountName
  }

  return {
    accountName,
    handleSetAccountName,
    isPseudoDuplicatedName,
    isValidName,
    localAccountName,
    requireValidAccountName
  }
}

export default useAccountNameValidation
