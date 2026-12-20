import { StyleSheet } from 'react-native'

import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'

type SSSearchTagFilterProps = {
  onToggle: (tag: string) => void
  selectedTags: string[]
  tags: string[]
}

type SSSearchTagFilterChipProps = {
  onToggle: (tag: string) => void
  selected: boolean
  tag: string
}

function SSSearchTagFilterChip({
  onToggle,
  selected,
  tag
}: SSSearchTagFilterChipProps) {
  function handlePress() {
    onToggle(tag)
  }

  return (
    <SSPressable
      onPress={handlePress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <SSText size="xs" uppercase color={selected ? 'white' : 'muted'}>
        {`#${tag}`}
      </SSText>
    </SSPressable>
  )
}

function SSSearchTagFilter({
  onToggle,
  selectedTags,
  tags
}: SSSearchTagFilterProps) {
  if (tags.length === 0) {
    return null
  }

  return (
    <SSVStack gap="xs">
      <SSText color="muted" size="xs" uppercase>
        {t('account.search.tags')}
      </SSText>
      <SSHStack gap="xs" style={styles.wrap}>
        {tags.map((tag) => (
          <SSSearchTagFilterChip
            key={tag}
            onToggle={onToggle}
            selected={selectedTags.includes(tag)}
            tag={tag}
          />
        ))}
      </SSHStack>
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  chip: {
    borderColor: Colors.gray[700],
    borderRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  chipSelected: {
    backgroundColor: Colors.gray[700]
  },
  wrap: { flexWrap: 'wrap' }
})

export default SSSearchTagFilter
