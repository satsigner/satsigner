import { useRouter } from 'expo-router'
import { useState } from 'react'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useArkStore } from '@/store/ark'
import { useBlockchainStore } from '@/store/blockchain'
import { useEcashStore } from '@/store/ecash'
import { useLightningStore } from '@/store/lightning'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { DetectedContent } from '@/utils/contentDetector'
import { startSignedTransactionDraft } from '@/utils/contentProcessor'
import { resolveDashboardScanHref } from '@/utils/dashboardScan'
import { hasAnySignature } from '@/utils/psbt'

export function useDashboardScan() {
  const router = useRouter()
  const [cameraVisible, setCameraVisible] = useState(false)

  const selectedNetwork = useBlockchainStore((state) => state.selectedNetwork)
  const accounts = useAccountsStore((state) => state.accounts)
  const arkAccounts = useArkStore((state) => state.accounts)
  const [ecashAccounts, activeEcashAccountId] = useEcashStore(
    useShallow((state) => [state.accounts, state.activeAccountId])
  )
  const lightningConfigured = useLightningStore((state) =>
    Boolean(state.config)
  )
  const [nostrIdentities, activeNostrNpub] = useNostrIdentityStore(
    useShallow((state) => [state.identities, state.activeIdentityNpub])
  )

  function openScan() {
    setCameraVisible(true)
  }

  function closeScan() {
    setCameraVisible(false)
  }

  function handleContentScanned(content: DetectedContent) {
    const bitcoinAccountIds = accounts
      .filter((account) => account.network === selectedNetwork)
      .map((account) => account.id)
    const href = resolveDashboardScanHref(content, {
      activeEcashAccountId,
      activeNostrNpub: activeNostrNpub ?? nostrIdentities[0]?.npub ?? null,
      arkAccountIds: arkAccounts
        .filter((account) => account.network === selectedNetwork)
        .map((account) => account.id),
      bitcoinAccountIds,
      hasEcashAccounts: ecashAccounts.length > 0,
      lightningConfigured
    })
    if (!href) {
      toast.error(t('camera.error.invalidContent'))
      return
    }
    if (content.type === 'bitcoin_transaction') {
      if (!hasAnySignature(content.cleaned)) {
        toast.error(t('transaction.preview.unsignedPsbt'))
        return
      }
      if (bitcoinAccountIds.length === 1) {
        startSignedTransactionDraft(
          useTransactionBuilderStore.getState(),
          bitcoinAccountIds[0],
          content.cleaned
        )
      }
    }
    router.navigate(href)
  }

  return {
    cameraVisible,
    closeScan,
    handleContentScanned,
    openScan
  }
}
