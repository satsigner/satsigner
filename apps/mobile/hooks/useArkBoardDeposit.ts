import { useRouter } from 'expo-router'
import type { Href } from 'expo-router'

import { useAccount } from '@/hooks/useAccount'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { ArkAccount } from '@/types/models/Ark'

function linkedSignTransactionHref(accountId: string): Href {
  return `/signer/bitcoin/account/${accountId}/signAndSend/signTransaction`
}

/**
 * Resumes a Payjoin board the linked on-chain account signed but has not
 * broadcast yet.
 */
export function useArkBoardDeposit(arkAccount: ArkAccount | undefined) {
  const router = useRouter()
  const linkedAccount = useAccount(arkAccount?.bitcoinAccountId)

  function resumeLinkedBroadcast() {
    if (!linkedAccount) {
      return
    }
    const store = useTransactionBuilderStore.getState()
    store.setAccountId(linkedAccount.id)
    router.navigate(linkedSignTransactionHref(linkedAccount.id))
  }

  return { linkedAccount, resumeLinkedBroadcast }
}
