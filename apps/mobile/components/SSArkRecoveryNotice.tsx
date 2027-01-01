import { StyleSheet } from 'react-native'

import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { ArkRecoveryIssue } from '@/types/models/Ark'

const ISSUE_KEYS: Record<ArkRecoveryIssue, string> = {
  failed: 'ark.recovery.failed',
  incomplete: 'ark.recovery.incomplete'
}

const DISMISS_HIT_SLOP = 12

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
        <SSVStack gap="xs" itemsCenter>
          <SSText center size="xs" style={styles.issue}>
            {t(ISSUE_KEYS[issue])}
          </SSText>
          <SSPressable hitSlop={DISMISS_HIT_SLOP} onPress={onDismissIssue}>
            <SSText color="muted" size="xs" uppercase>
              {t('common.dismiss')}
            </SSText>
          </SSPressable>
        </SSVStack>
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
