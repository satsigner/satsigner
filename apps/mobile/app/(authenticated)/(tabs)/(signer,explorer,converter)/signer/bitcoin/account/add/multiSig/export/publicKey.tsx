import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSPublicKeyExport from '@/components/SSPublicKeyExport'
import { useAsyncEffect } from '@/hooks/useAsyncEffect'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useBlockchainStore } from '@/store/blockchain'
import { getPubkeyExportFormats } from '@/utils/bitcoin'
import type { PubkeyExportFormat } from '@/utils/bitcoin'
import { decryptAccountKeySecret, decryptKeySecret } from '@/utils/decryption'
import { extractPublicKeyFromObjectSecret } from '@/utils/key'
import { sharePublicKeyFile } from '@/utils/keyExport'

export default function PublicKeyPage() {
  const { keyIndex } = useLocalSearchParams<{ keyIndex: string }>()
  const router = useRouter()
  const network = useBlockchainStore((state) => state.selectedNetwork)
  const keyIndexNum = Number.parseInt(keyIndex || '0', 10)
  const [accountName, scriptVersion, getAccountData] = useAccountBuilderStore(
    useShallow((state) => [
      state.name,
      state.keys[keyIndexNum]?.scriptVersion || 'P2WPKH',
      state.getAccountData
    ])
  )

  const [isLoading, setIsLoading] = useState(true)
  const [publicKey, setPublicKey] = useState('')

  async function getPublicKey() {
    if (!keyIndex) {
      return
    }
    const accountData = getAccountData()
    const key = accountData.keys[keyIndexNum]
    if (!key) {
      toast.error('Key not found')
      return
    }
    const secret = key.secret
      ? await decryptKeySecret(key)
      : await decryptAccountKeySecret(accountData.id, keyIndexNum)
    const extendedPublicKey = extractPublicKeyFromObjectSecret(secret)
    if (!extendedPublicKey) {
      toast.error('Could not extract public key')
      return
    }
    setPublicKey(extendedPublicKey)
  }

  useAsyncEffect(async () => {
    setIsLoading(true)
    try {
      await getPublicKey()
    } catch {
      toast.error('Failed to get public key')
    }
    setIsLoading(false)
  }, [keyIndex])

  function handleDownload(exportedKey: string, format: PubkeyExportFormat) {
    sharePublicKeyFile({
      accountName,
      format,
      keyIndex: keyIndexNum,
      network,
      publicKey: exportedKey
    })
  }

  function handleCancel() {
    router.back()
  }

  // Keys being added here are multisig keys.
  const formats = getPubkeyExportFormats('multisig', scriptVersion)

  return (
    <SSPublicKeyExport
      formats={formats}
      isLoading={isLoading}
      network={network}
      publicKey={publicKey}
      onCancel={handleCancel}
      onDownload={handleDownload}
    />
  )
}
