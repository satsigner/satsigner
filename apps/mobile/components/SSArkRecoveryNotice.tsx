import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { ArkRecoveryIssue } from '@/types/models/Ark'

const ISSUE_KEYS: Record<ArkRecoveryIssue, string> = {
  failed: 'ark.recovery.failed',
  incomplete: 'ark.recovery.incomplete'
}

type SSArkRecoveryNoticeProps = {
  isPending: boolean
  issue: ArkRecoveryIssue | undefined
  onDismissIssue: () => void
}

function SSArkRecoveryNotice({
  isPending,
  issue,
  onDismissIssue
}: SSArkRecoveryNoticeProps) {
  return (
    <>
      {isPending && (
        <SSText center color="muted" size="xs">
          {t('ark.recovery.pending')}
        </SSText>
      )}
      {issue && (
        <SSText center size="xs" style={styles.issue} onPress={onDismissIssue}>
          {t(ISSUE_KEYS[issue])}
        </SSText>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  issue: {
    color: Colors.warning
  }
})

export default SSArkRecoveryNotice
