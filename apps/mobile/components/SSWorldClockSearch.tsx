import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import { SSIconSearch } from '@/components/icons'
import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors, Sizes, Typography } from '@/styles'
import type { WorldClockLocation } from '@/utils/timeZones'

type SSWorldClockSearchProps = {
  query: string
  results: WorldClockLocation[]
  onChangeQuery: (query: string) => void
  onSelect: (location: WorldClockLocation) => void
}

const SEARCH_ICON_SIZE = 14

function SSWorldClockSearch({
  query,
  results,
  onChangeQuery,
  onSelect
}: SSWorldClockSearchProps) {
  return (
    <View style={styles.container}>
      <View style={styles.inputRow}>
        <SSIconSearch height={SEARCH_ICON_SIZE} width={SEARCH_ICON_SIZE} />
        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={onChangeQuery}
          placeholder={t('converter.time.world.searchPlaceholder')}
          placeholderTextColor={Colors.gray[500]}
          returnKeyType="search"
          style={styles.input}
          value={query}
        />
      </View>
      {results.map((location) => (
        <Pressable
          key={location.id}
          accessibilityRole="button"
          accessibilityLabel={t('converter.time.world.add', {
            name: location.name
          })}
          onPress={() => onSelect(location)}
          style={({ pressed }) => [styles.result, pressed && styles.pressed]}
        >
          <SSText size="sm">{location.name}</SSText>
          <SSText size="xxs" numberOfLines={1} style={styles.resultMeta}>
            {location.country ? `${location.country} · ` : ''}
            {location.timeZone.replaceAll('_', ' ')}
          </SSText>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1
  },
  input: {
    color: Colors.white,
    flex: 1,
    fontFamily: Typography.geistRegular,
    fontSize: Sizes.text.fontSize.sm,
    paddingVertical: 12
  },
  inputRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20
  },
  pressed: {
    backgroundColor: Colors.gray[900]
  },
  result: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1,
    gap: 2,
    paddingHorizontal: 20,
    paddingVertical: 10
  },
  resultMeta: {
    color: Colors.gray[450]
  }
})

export default SSWorldClockSearch
