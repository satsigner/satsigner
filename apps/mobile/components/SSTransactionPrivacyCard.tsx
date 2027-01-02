import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import SSPrivacyFindingList from '@/components/SSPrivacyFindingList'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { Grade, ScoringResult } from '@/utils/privacy/types'

const GRADE_COLOR: Record<Grade, string> = {
  'A+': Colors.success,
  B: Colors.success,
  C: Colors.warning,
  D: Colors.error,
  F: Colors.error
}

type SSTransactionPrivacyCardProps = {
  result: ScoringResult
}

/**
 * Privacy analysis of a transaction that is already on chain: its score and
 * the findings behind it, collapsed until the user asks for the details.
 */
export default function SSTransactionPrivacyCard({
  result
}: SSTransactionPrivacyCardProps) {
  const [open, setOpen] = useState(false)

  return (
    <SSVStack gap="sm">
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen((previous) => !previous)}
        style={styles.header}
      >
        <SSHStack justifyBetween>
          <SSText color="muted" uppercase>
            {t('privacy.card.title')}
          </SSText>
          <SSHStack gap="xs">
            <View
              style={[
                styles.dot,
                { backgroundColor: GRADE_COLOR[result.grade] }
              ]}
            />
            <SSText>{result.grade}</SSText>
            <SSText color="muted" size="sm">
              {t('privacy.badge.score', { score: result.score })}
            </SSText>
          </SSHStack>
        </SSHStack>
      </Pressable>
      {open && (
        <SSVStack gap="sm">
          {result.findings.length === 0 ? (
            <SSText color="muted" size="sm">
              {t('privacy.sheet.noFindings')}
            </SSText>
          ) : (
            <SSPrivacyFindingList findings={result.findings} />
          )}
        </SSVStack>
      )}
      <SSText color="muted" size="xs">
        {open ? t('common.less') : t('privacy.card.showDetails')}
      </SSText>
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: 4,
    height: 8,
    width: 8
  },
  header: {
    borderColor: Colors.gray[800],
    borderRadius: 5,
    borderWidth: 1,
    padding: 10
  }
})
