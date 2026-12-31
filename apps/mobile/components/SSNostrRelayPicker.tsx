import { Stack } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { NOSTR_RELAYS, NOSTR_RELAY_PROTOCOL_PREFIX } from '@/constants/nostr'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { NostrRelay } from '@/types/models/Nostr'
import {
  addRelayUrl,
  customRelays,
  isRelayHost,
  searchRelays,
  stripRelayProtocol,
  toggleRelayUrl
} from '@/utils/nostrRelayUrl'

import SSButton from './SSButton'
import SSCheckbox from './SSCheckbox'
import SSText from './SSText'
import SSTextInput from './SSTextInput'

type RelayRowProps = {
  relay: NostrRelay
  selected: boolean
  onPress: () => void
}

function RelayRow({ relay, selected, onPress }: RelayRowProps) {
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

type SSNostrRelayPickerProps = {
  initialRelays: string[]
  title: string
  onSave: (relays: string[]) => void
}

function SSNostrRelayPicker({
  initialRelays,
  title,
  onSave
}: SSNostrRelayPickerProps) {
  const [selectedRelays, setSelectedRelays] = useState(initialRelays)
  const [customRelayUrl, setCustomRelayUrl] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  function handleRelayToggle(url: string) {
    setSelectedRelays((relays) => toggleRelayUrl(relays, url))
  }

  function handleCustomRelayChange(value: string) {
    setCustomRelayUrl(stripRelayProtocol(value))
  }

  function handleAddCustomRelay() {
    setSelectedRelays((relays) =>
      addRelayUrl(relays, NOSTR_RELAY_PROTOCOL_PREFIX + customRelayUrl)
    )
    setCustomRelayUrl('')
  }

  function handleSave() {
    onSave(selectedRelays)
  }

  return (
    <SSMainLayout style={styles.mainLayout}>
      <Stack.Screen
        options={{
          headerTitle: () => <SSText uppercase>{title}</SSText>
        }}
      />
      <SSScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SSVStack gap="lg">
          <SSVStack gap="sm">
            <SSText uppercase>{t('nostrIdentity.relays.public')}</SSText>
            <SSTextInput
              placeholder={t('nostrIdentity.relays.search')}
              value={searchQuery}
              align="left"
              onChangeText={setSearchQuery}
            />
            {searchRelays(NOSTR_RELAYS, searchQuery).map((relay) => (
              <RelayRow
                key={relay.url}
                relay={relay}
                selected={selectedRelays.includes(relay.url)}
                onPress={() => handleRelayToggle(relay.url)}
              />
            ))}
          </SSVStack>
          <SSVStack gap="md">
            <SSText uppercase>{t('nostrIdentity.relays.custom')}</SSText>
            {customRelays(selectedRelays).map((relay) => (
              <RelayRow
                key={relay.url}
                relay={relay}
                selected
                onPress={() => handleRelayToggle(relay.url)}
              />
            ))}
            <SSVStack gap="sm">
              <SSHStack gap="xs">
                <SSText color="muted" size="lg" style={styles.relayInputAddOn}>
                  {NOSTR_RELAY_PROTOCOL_PREFIX}
                </SSText>
                <View style={styles.relayInputContainer}>
                  <SSTextInput
                    placeholder={t('nostrIdentity.relays.inputPlaceholder')}
                    value={customRelayUrl}
                    align="left"
                    onChangeText={handleCustomRelayChange}
                  />
                </View>
              </SSHStack>
              <SSButton
                label={t('nostrIdentity.relays.addCustom')}
                variant="outline"
                onPress={handleAddCustomRelay}
                disabled={!isRelayHost(customRelayUrl)}
              />
            </SSVStack>
          </SSVStack>
          <SSButton
            label={t('common.save')}
            variant="secondary"
            onPress={handleSave}
          />
        </SSVStack>
      </SSScrollView>
    </SSMainLayout>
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

export default SSNostrRelayPicker
