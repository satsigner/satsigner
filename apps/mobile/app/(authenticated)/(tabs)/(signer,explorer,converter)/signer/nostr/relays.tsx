import { useRouter } from 'expo-router'

import SSNostrRelayPicker from '@/components/SSNostrRelayPicker'
import { t } from '@/locales'
import { useNostrIdentityStore } from '@/store/nostrIdentity'

export default function NostrRelays() {
  const router = useRouter()
  const relays = useNostrIdentityStore((state) => state.relays)
  const setRelays = useNostrIdentityStore((state) => state.setRelays)

  function handleSave(selectedRelays: string[]) {
    setRelays(selectedRelays)
    router.back()
  }

  return (
    <SSNostrRelayPicker
      initialRelays={relays}
      title={t('nostrIdentity.relays.title')}
      onSave={handleSave}
    />
  )
}
