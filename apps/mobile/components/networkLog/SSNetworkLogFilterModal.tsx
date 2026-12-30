import { StyleSheet } from 'react-native'

import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import { NETWORK_LOG_FILTER_KEYS } from '@/constants/networkLog'
import SSHStack from '@/layouts/SSHStack'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type {
  NetworkLogFilterKey,
  NetworkLogFilters
} from '@/types/models/NetworkLog'
import { getNetworkLogFilterLabel } from '@/utils/networkLog/view'

type ToggleNetworkLogFilter = <Key extends NetworkLogFilterKey>(
  key: Key,
  value: NetworkLogFilters[Key][number]
) => void

type SSNetworkLogFilterModalProps = {
  filters: NetworkLogFilters
  onClose: () => void
  onReset: () => void
  onToggle: ToggleNetworkLogFilter
  options: NetworkLogFilters
  visible: boolean
}

type SSNetworkLogFilterGroupProps<Key extends NetworkLogFilterKey> = {
  filterKey: Key
  onToggle: ToggleNetworkLogFilter
  options: NetworkLogFilters[Key]
  selected: readonly string[]
}

function SSNetworkLogFilterGroup<Key extends NetworkLogFilterKey>({
  filterKey,
  onToggle,
  options,
  selected
}: SSNetworkLogFilterGroupProps<Key>) {
  if (options.length === 0) {
    return null
  }
  return (
    <SSVStack gap="sm">
      <SSText color="muted" size="xs" uppercase>
        {t(`settings.developer.network.field.${filterKey}`)}
      </SSText>
      <SSHStack gap="xs" style={styles.options}>
        {options.map((option) => {
          const isSelected = selected.includes(option)
          return (
            <SSPressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isSelected }}
              key={option}
              onPress={() => onToggle(filterKey, option)}
              style={[styles.chip, isSelected && styles.chipSelected]}
            >
              <SSText
                color={isSelected ? 'white' : 'muted'}
                size="sm"
                uppercase
              >
                {getNetworkLogFilterLabel(filterKey, option)}
              </SSText>
            </SSPressable>
          )
        })}
      </SSHStack>
    </SSVStack>
  )
}

function SSNetworkLogFilterModal({
  filters,
  onClose,
  onReset,
  onToggle,
  options,
  visible
}: SSNetworkLogFilterModalProps) {
  return (
    <SSModal
      compact
      fullOpacity
      label={t('common.close')}
      onClose={onClose}
      title={t('settings.developer.network.filters')}
      visible={visible}
    >
      <SSScrollView style={styles.scroll}>
        <SSVStack gap="lg">
          {NETWORK_LOG_FILTER_KEYS.map((key) => (
            <SSNetworkLogFilterGroup
              filterKey={key}
              key={key}
              onToggle={onToggle}
              options={options[key]}
              selected={filters[key]}
            />
          ))}
          <SSButton
            label={t('common.reset')}
            onPress={onReset}
            variant="outline"
          />
        </SSVStack>
      </SSScrollView>
    </SSModal>
  )
}

const styles = StyleSheet.create({
  chip: {
    borderColor: Colors.gray[700],
    borderRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  chipSelected: { backgroundColor: Colors.gray[700] },
  options: { flexWrap: 'wrap' },
  scroll: { alignSelf: 'stretch' }
})

export default SSNetworkLogFilterModal
