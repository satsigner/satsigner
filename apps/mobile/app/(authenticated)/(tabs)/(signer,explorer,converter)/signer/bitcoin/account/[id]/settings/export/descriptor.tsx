import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { toast } from 'sonner-native'

import SSDescriptorExport from '@/components/SSDescriptorExport'
import { useAsyncEffect } from '@/hooks/useAsyncEffect'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { decryptAccountKeySecret } from '@/utils/decryption'
import { getOutputDescriptorStringForKey } from '@/utils/getOutputDescriptorForKey'
import { getKeyDisplayName } from '@/utils/key'
import { shareDescriptorFile } from '@/utils/keyExport'

export default function DescriptorPage() {
  const { id: accountId, keyIndex } = useLocalSearchParams<
    AccountSearchParams & { keyIndex: string }
  >()
  const router = useRouter()

  const account = useAccountsStore((state) =>
    state.accounts.find((_account) => _account.id === accountId)
  )
  const network = useBlockchainStore((state) => state.selectedNetwork)

  const [descriptor, setDescriptor] = useState('')
  const [isLoading, setIsLoading] = useState(true)

  const accountName = account?.name ?? ''
  const keyIndexNum = Number.parseInt(keyIndex, 10)
  const key = account?.keys[keyIndexNum]
  const keyName = getKeyDisplayName(key, keyIndexNum)

  async function getDescriptor() {
    if (!account || !keyIndex) {
      return
    }
    if (!key) {
      toast.error('Key not found')
      return
    }
    const decryptedSecret = await decryptAccountKeySecret(account.id, key.index)
    const descriptorString = await getOutputDescriptorStringForKey(
      key,
      decryptedSecret,
      network
    )
    if (!descriptorString) {
      toast.error('Could not generate descriptor')
      return
    }
    setDescriptor(descriptorString)
  }

  useAsyncEffect(async () => {
    setIsLoading(true)
    try {
      await getDescriptor()
    } catch {
      toast.error('Failed to get descriptor')
    }
    setIsLoading(false)
  }, [account, keyIndex])

  function handleDownload() {
    shareDescriptorFile({ accountName, descriptor, keyName })
  }

  function handleCancel() {
    router.back()
  }

  if (!account) {
    return <Redirect href="/" />
  }

  return (
    <SSDescriptorExport
      creationType={key?.creationType}
      descriptor={descriptor}
      isLoading={isLoading}
      keyName={keyName}
      scriptVersion={key?.scriptVersion || 'P2PKH'}
      onCancel={handleCancel}
      onDownload={handleDownload}
    />
  )
}
