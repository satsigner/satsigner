import { ScrollView, StyleSheet } from 'react-native'

import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSPrivacyFindingList from '@/components/SSPrivacyFindingList'
import SSText from '@/components/SSText'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { ScoringResult } from '@/utils/privacy/types'

type SSPayjoinPrivacyPromptProps = {
  result: ScoringResult
  onAccept: () => void
  onDecline: () => void
}

/**
 * Shown before a Payjoin proposal is signed: what the proposal reveals, so the
 * user can still decline it and sign the original transaction instead.
 */
export default function SSPayjoinPrivacyPrompt({
  result,
  onAccept,
  onDecline
}: SSPayjoinPrivacyPromptProps) {
  return (
    <SSModal visible fullOpacity onClose={onDecline}>
      <SSVStack gap="md" style={styles.container}>
        <SSText uppercase>{t('privacy.payjoin.title')}</SSText>
        <SSText color="muted" size="sm">
          {t('privacy.payjoin.helper', {
            grade: result.grade,
            score: result.score
          })}
        </SSText>
        <ScrollView style={styles.findings}>
          <SSPrivacyFindingList findings={result.findings} />
        </ScrollView>
        <SSButton
          label={t('privacy.payjoin.sign')}
          variant="secondary"
          onPress={onAccept}
        />
        <SSButton
          label={t('privacy.payjoin.decline')}
          variant="ghost"
          onPress={onDecline}
        />
      </SSVStack>
    </SSModal>
  )
}

const styles = StyleSheet.create({
  container: {
    maxHeight: '80%'
  },
  findings: {
    flexGrow: 0
  }
})
