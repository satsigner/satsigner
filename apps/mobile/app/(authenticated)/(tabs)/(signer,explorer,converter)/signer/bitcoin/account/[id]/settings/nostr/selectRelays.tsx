import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { NOSTR_RELAYS, NOSTR_RELAY_PROTOCOL_PREFIX } from '@/constants/nostr'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t, tn } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { Colors } from '@/styles'
import type { NostrRelay } from '@/types/models/Nostr'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { isRelayHost, stripRelayProtocol } from '@/utils/nostrRelayUrl'

type SSNostrRelayProps = {
  relay: NostrRelay
  selected: boolean
  onPress: () => void
}

const tl = tn('account.nostrSync.relays')

function SSNostrRelaysSelection() {
  const { id: accountId } = useLocalSearchParams<AccountSearchParams>()
  const [customRelayUrl, setCustomRelayUrl] = useState('')

  const [account, updateAccountNostr] = useAccountsStore(
    useShallow((state) => [
      state.accounts.find((_account) => _account.id === accountId),
      state.updateAccountNostr
    ])
  )

  const [selectedRelays, setSelectedRelays] = useState<string[]>(
    account?.nostr.relays || []
  )

  function saveChanges() {
    if (!accountId) {
      return
    }
    updateAccountNostr(accountId, { relays: selectedRelays })
    router.back()
  }

  function handleRelayToggle(relayUrl: string) {
    const newSelectedRelays = selectedRelays.includes(relayUrl)
      ? selectedRelays.filter((url) => url !== relayUrl)
      : [...selectedRelays, relayUrl]

    setSelectedRelays(newSelectedRelays)
  }

  function handleCustomRelayChange(value: string) {
    setCustomRelayUrl(stripRelayProtocol(value))
  }

  function handleAddCustomRelay() {
    if (!customRelayUrl) {
      return
    }

    const relayUrl = NOSTR_RELAY_PROTOCOL_PREFIX + customRelayUrl

    if (!selectedRelays.includes(relayUrl)) {
      setSelectedRelays([...selectedRelays, relayUrl])
    }

    setCustomRelayUrl('')
  }

  return (
    <SSMainLayout style={styles.mainLayout}>
      <Stack.Screen
        options={{
          headerTitle: () => <SSText uppercase>{tl('title')}</SSText>
        }}
      />
      <SSScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SSVStack gap="lg">
          <SSVStack gap="sm">
            <SSText uppercase>{tl('public')}</SSText>
            {NOSTR_RELAYS.map((relay) => (
              <SSNostrRelay
                key={relay.url}
                relay={relay}
                onPress={() => handleRelayToggle(relay.url)}
                selected={selectedRelays.includes(relay.url)}
              />
            ))}
          </SSVStack>
          <SSVStack gap="md">
            <SSText uppercase>{tl('custom')}</SSText>
            {selectedRelays
              .filter((url) => !NOSTR_RELAYS.some((relay) => relay.url === url))
              .map((url) => (
                <SSNostrRelay
                  key={url}
                  selected
                  relay={{
                    name: url.replace(NOSTR_RELAY_PROTOCOL_PREFIX, ''),
                    url
                  }}
                  onPress={() => handleRelayToggle(url)}
                />
              ))}
            <SSVStack gap="sm">
              <SSHStack gap="xs">
                <SSText color="muted" size="lg" style={styles.relayInputAddOn}>
                  {NOSTR_RELAY_PROTOCOL_PREFIX}
                </SSText>
                <View style={styles.relayInputContainer}>
                  <SSTextInput
                    placeholder={tl('inputPlaceholder')}
                    value={customRelayUrl}
                    align="left"
                    onChangeText={handleCustomRelayChange}
                  />
                </View>
              </SSHStack>
              <SSButton
                label={tl('addCustomRelay')}
                variant="outline"
                onPress={handleAddCustomRelay}
                disabled={!isRelayHost(customRelayUrl)}
              />
            </SSVStack>
          </SSVStack>
          <SSButton
            label={t('common.save')}
            variant="secondary"
            onPress={saveChanges}
          />
        </SSVStack>
      </SSScrollView>
    </SSMainLayout>
  )
}

function SSNostrRelay({ relay, selected, onPress }: SSNostrRelayProps) {
  return (
    <SSHStack gap="sm">
      <SSCheckbox selected={selected} onPress={onPress} />
      <SSVStack gap="none">
        <SSText>{relay.name}</SSText>
        <SSText size="xs" color="muted">
          {relay.url}
        </SSText>
      </SSVStack>
    </SSHStack>
  )
}

const styles = StyleSheet.create({
  mainLayout: {
    paddingTop: 10
  },
  relayInputAddOn: {
    backgroundColor: Colors.barGray,
    borderRadius: 2,
    paddingHorizontal: 7,
    paddingVertical: 14
  },
  relayInputContainer: {
    flexGrow: 1
  },
  scrollContent: {
    paddingBottom: 20
  }
})

export default SSNostrRelaysSelection
