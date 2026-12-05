import { StyleSheet } from 'react-native'

import { SSIconSearch } from '@/components/icons'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Sizes } from '@/styles'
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
    <SSVStack gap="none" style={styles.container}>
      <SSVStack gap="none" style={styles.inputRow}>
        <SSTextInput
          actionRight={
            <SSIconSearch height={SEARCH_ICON_SIZE} width={SEARCH_ICON_SIZE} />
          }
          align="left"
          autoCapitalize="none"
          onChangeText={onChangeQuery}
          placeholder={t('converter.time.world.searchPlaceholder')}
          returnKeyType="search"
          size="small"
          style={styles.input}
          value={query}
        />
      </SSVStack>
      {results.map((location) => (
        <SSPressable
          key={location.id}
          accessibilityRole="button"
          accessibilityLabel={t('converter.time.world.add', {
            name: location.name
          })}
          onPress={() => onSelect(location)}
          style={styles.result}
        >
          <SSVStack gap="xxs">
            <SSText size="sm">{location.name}</SSText>
            <SSText size="xxs" numberOfLines={1} style={styles.resultMeta}>
              {location.country ? `${location.country} · ` : ''}
              {location.timeZone.replaceAll('_', ' ')}
            </SSText>
          </SSVStack>
        </SSPressable>
      ))}
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  container: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1
  },
  input: {
    fontSize: Sizes.text.fontSize.sm
  },
  inputRow: {
    paddingHorizontal: 20,
    paddingVertical: 10
  },
  result: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 10
  },
  resultMeta: {
    color: Colors.gray[450]
  }
})

export default SSWorldClockSearch
