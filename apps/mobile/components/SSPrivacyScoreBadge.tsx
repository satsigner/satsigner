import { Pressable, StyleSheet, View } from 'react-native'

import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { Grade } from '@/utils/privacy/types'

const GRADE_COLOR: Record<Grade, string> = {
  'A+': Colors.success,
  B: Colors.success,
  C: Colors.warning,
  D: Colors.error,
  F: Colors.error
}

type SSPrivacyScoreBadgeProps = {
  grade: Grade
  score: number
  onPress: () => void
}

export default function SSPrivacyScoreBadge({
  grade,
  score,
  onPress
}: SSPrivacyScoreBadgeProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('privacy.badge.accessibilityLabel', {
        grade,
        score
      })}
      onPress={onPress}
      style={styles.container}
    >
      <SSText color="muted" size="sm" uppercase>
        {t('privacy.badge.title')}
      </SSText>
      <View style={styles.scoreRow}>
        <View
          style={[styles.gradeDot, { backgroundColor: GRADE_COLOR[grade] }]}
        />
        <SSText size="lg">{grade}</SSText>
        <SSText color="muted" size="sm">
          {t('privacy.badge.score', { score })}
        </SSText>
        <SSText color="muted" size="sm">
          {t('privacy.badge.details')}
        </SSText>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  container: {
    borderColor: Colors.gray[700],
    borderRadius: 5,
    borderWidth: 1,
    gap: 4,
    padding: 10
  },
  gradeDot: {
    borderRadius: 4,
    height: 8,
    width: 8
  },
  scoreRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8
  }
})
