import { useLocalSearchParams, useRouter } from 'expo-router'

import SSNostrRelayPicker from '@/components/SSNostrRelayPicker'
import { useAccount } from '@/hooks/useAccount'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import type { AccountSearchParams } from '@/types/navigation/searchParams'

export default function SelectRelays() {
  const { id: accountId } = useLocalSearchParams<AccountSearchParams>()
  const router = useRouter()
  const account = useAccount(accountId)
  const updateAccountNostr = useAccountsStore(
    (state) => state.updateAccountNostr
  )

  function handleSave(relays: string[]) {
    if (!accountId) {
      return
    }
    updateAccountNostr(accountId, { relays })
    router.back()
  }

  return (
    <SSNostrRelayPicker
      initialRelays={account?.nostr.relays ?? []}
      title={t('account.nostrSync.relays.title')}
      onSave={handleSave}
    />
  )
}
