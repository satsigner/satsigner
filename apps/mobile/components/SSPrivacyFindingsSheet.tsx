import type { BottomSheetMethods } from '@gorhom/bottom-sheet/lib/typescript/types'
import type { RefObject } from 'react'
import { StyleSheet, View } from 'react-native'

import SSBottomSheet from '@/components/SSBottomSheet'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { DraftPrivacyCheck } from '@/utils/privacy/draftPrivacy'
import { localizeFinding } from '@/utils/privacy/findingText'
import type {
  SafetyItem,
  SafetyTone
} from '@/utils/privacy/preBroadcastChecklist'
import type { Finding, Severity } from '@/utils/privacy/types'

const SEVERITY_COLOR: Record<Severity, string> = {
  critical: Colors.error,
  good: Colors.success,
  high: Colors.error,
  low: Colors.gray[300],
  medium: Colors.warning
}

const TONE_COLOR: Record<SafetyTone, string> = {
  bad: Colors.error,
  good: Colors.success,
  info: Colors.gray[300],
  warn: Colors.warning
}

const SAFETY_KEYS: Record<string, string> = {
  dust: 'privacy.safety.dust',
  'fee-absurd': 'privacy.safety.feeAbsurd',
  'fee-high': 'privacy.safety.feeHigh',
  'fee-low': 'privacy.safety.feeLow',
  'locktime-none': 'privacy.safety.locktimeNone',
  partial: 'privacy.safety.partial',
  'rbf-off': 'privacy.safety.rbfOff',
  'rbf-on': 'privacy.safety.rbfOn',
  'reused-output': 'privacy.safety.reusedOutput',
  'signatures-later': 'privacy.safety.signaturesLater',
  unsigned: 'privacy.safety.unsigned'
}

type SSPrivacyFindingsSheetProps = {
  check: DraftPrivacyCheck
  sheetRef: RefObject<BottomSheetMethods | null>
}

export default function SSPrivacyFindingsSheet({
  check,
  sheetRef
}: SSPrivacyFindingsSheetProps) {
  return (
    <SSBottomSheet ref={sheetRef} title={t('privacy.sheet.title')}>
      <SSVStack gap="md">
        <SSText color="muted" size="sm">
          {t('privacy.sheet.disclaimer')}
        </SSText>
        <FindingList findings={check.checklist.reveals} />
        <SafetyList items={check.checklist.safety} />
      </SSVStack>
    </SSBottomSheet>
  )
}

function FindingList({ findings }: { findings: Finding[] }) {
  if (findings.length === 0) {
    return <SSText size="sm">{t('privacy.sheet.noFindings')}</SSText>
  }

  return (
    <SSVStack gap="sm">
      <SSText color="muted" size="sm" uppercase>
        {t('privacy.sheet.reveals')}
      </SSText>
      {findings.map((finding) => (
        <FindingRow key={finding.id} finding={finding} />
      ))}
    </SSVStack>
  )
}

function FindingRow({ finding }: { finding: Finding }) {
  const text = localizeFinding(finding)
  return (
    <View style={styles.row}>
      <SSHStack gap="xs">
        <View
          style={[
            styles.dot,
            { backgroundColor: SEVERITY_COLOR[finding.severity] }
          ]}
        />
        <SSText size="sm" style={styles.rowTitle}>
          {text.title}
        </SSText>
      </SSHStack>
      <SSText color="muted" size="sm">
        {text.description}
      </SSText>
      {text.recommendation !== '' && (
        <SSText color="muted" size="sm">
          {text.recommendation}
        </SSText>
      )}
    </View>
  )
}

function SafetyList({ items }: { items: SafetyItem[] }) {
  if (items.length === 0) {
    return null
  }

  return (
    <SSVStack gap="sm">
      <SSText color="muted" size="sm" uppercase>
        {t('privacy.sheet.checks')}
      </SSText>
      {items.map((item) => (
        <SafetyRow key={item.id} item={item} />
      ))}
    </SSVStack>
  )
}

function SafetyRow({ item }: { item: SafetyItem }) {
  const key = SAFETY_KEYS[item.id]
  return (
    <SSHStack gap="xs">
      <View style={[styles.dot, { backgroundColor: TONE_COLOR[item.tone] }]} />
      <SSText size="sm">{t(key, item.params)}</SSText>
    </SSHStack>
  )
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: 4,
    height: 8,
    marginTop: 4,
    width: 8
  },
  row: {
    gap: 2
  },
  rowTitle: {
    flexShrink: 1
  }
})
