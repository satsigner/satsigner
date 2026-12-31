import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { toast } from 'sonner-native'

import SSPublicKeyExport from '@/components/SSPublicKeyExport'
import { useAsyncEffect } from '@/hooks/useAsyncEffect'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { getPubkeyExportFormats } from '@/utils/bitcoin'
import type { PubkeyExportFormat } from '@/utils/bitcoin'
import { decryptAccountKeySecret } from '@/utils/decryption'
import { extractPublicKeyFromObjectSecret } from '@/utils/key'
import { sharePublicKeyFile } from '@/utils/keyExport'

export default function PublicKeyPage() {
  const { id: accountId, keyIndex } = useLocalSearchParams<
    AccountSearchParams & { keyIndex: string }
  >()
  const router = useRouter()

  const account = useAccountsStore((state) =>
    state.accounts.find((_account) => _account.id === accountId)
  )
  const network = useBlockchainStore((state) => state.selectedNetwork)

  const [isLoading, setIsLoading] = useState(true)
  const [publicKey, setPublicKey] = useState('')

  const accountName = account?.name ?? ''
  const keyIndexNum = Number.parseInt(keyIndex || '0', 10)
  const key = keyIndex ? account?.keys[keyIndexNum] : undefined

  async function getPublicKey() {
    if (!account || !key) {
      return
    }
    const secret = await decryptAccountKeySecret(account.id, key.index)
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
  }, [account, key])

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

  if (!account) {
    return <Redirect href="/" />
  }

  const formats = getPubkeyExportFormats(
    account.policyType,
    key?.scriptVersion || 'P2PKH'
  )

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
