import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSDescriptorExport from '@/components/SSDescriptorExport'
import { useAsyncEffect } from '@/hooks/useAsyncEffect'
import { t } from '@/locales'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useBlockchainStore } from '@/store/blockchain'
import { getOutputDescriptorStringForKey } from '@/utils/getOutputDescriptorForKey'
import { getKeyDisplayName } from '@/utils/key'
import { shareDescriptorFile } from '@/utils/keyExport'

export default function DescriptorPage() {
  const { keyIndex } = useLocalSearchParams<{ keyIndex: string }>()
  const router = useRouter()
  const network = useBlockchainStore((state) => state.selectedNetwork)
  const keyIndexNum = Number.parseInt(keyIndex, 10)
  const [accountName, key] = useAccountBuilderStore(
    useShallow((state) => [state.name, state.keys[keyIndexNum]])
  )

  const [isLoading, setIsLoading] = useState(true)
  const [descriptor, setDescriptor] = useState('')

  const keyName = getKeyDisplayName(key, keyIndexNum)

  async function getDescriptor() {
    if (!key) {
      toast.error('Key not found')
      return
    }

    const descriptorString =
      typeof key.secret === 'object'
        ? await getOutputDescriptorStringForKey(key, key.secret, network)
        : ''
    if (!descriptorString) {
      toast.error('No descriptors available for this key')
      return
    }
    setDescriptor(descriptorString)
  }

  useAsyncEffect(async () => {
    setIsLoading(true)
    try {
      await getDescriptor()
    } catch {
      toast.error(t('account.descriptors.fetchFailed'))
    }
    setIsLoading(false)
  }, [key, network])

  function handleDownload() {
    shareDescriptorFile({ accountName, descriptor, keyName })
  }

  function handleCancel() {
    router.back()
  }

  return (
    <SSDescriptorExport
      creationType={key?.creationType}
      descriptor={descriptor}
      isLoading={isLoading}
      keyName={keyName}
      scriptVersion={key?.scriptVersion}
      onCancel={handleCancel}
      onDownload={handleDownload}
    />
  )
}
