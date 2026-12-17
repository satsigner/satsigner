import type { ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import type { StyleProp, TextStyle } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import { isAutomaticTag } from '@/utils/automaticTags'

import SSText from './SSText'

type SSUtxoBadgesProps = {
  excluded: boolean
  tags: string[]
  tagStyle?: StyleProp<TextStyle>
  children?: ReactNode
}

function SSUtxoBadges({
  excluded,
  tags,
  tagStyle,
  children
}: SSUtxoBadgesProps) {
  return (
    <SSHStack gap="xs" style={styles.badges}>
      {excluded ? (
        <SSText
          size="xs"
          uppercase
          numberOfLines={1}
          style={styles.excludedBadge}
        >
          {t('utxo.exclude.badge')}
        </SSText>
      ) : null}
      {tags.map((tag) => (
        <SSText
          key={tag}
          size="xs"
          numberOfLines={1}
          style={[
            styles.tag,
            isAutomaticTag(tag) && styles.tagAutomatic,
            tagStyle
          ]}
        >
          {tag}
        </SSText>
      ))}
      {children}
    </SSHStack>
  )
}

const styles = StyleSheet.create({
  badges: {
    flexShrink: 0
  },
  excludedBadge: {
    borderColor: Colors.mainRed,
    borderRadius: 4,
    borderWidth: 1,
    color: Colors.mainRed,
    paddingHorizontal: 5,
    paddingVertical: 1
  },
  tag: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.gray[700],
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    textAlign: 'right'
  },
  tagAutomatic: {
    backgroundColor: Colors.transparent,
    borderColor: Colors.gray[600],
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 1
  }
})

export default SSUtxoBadges
