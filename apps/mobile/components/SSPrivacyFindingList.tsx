import { StyleSheet, View } from 'react-native'

import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { Colors } from '@/styles'
import { localizeFinding } from '@/utils/privacy/findingText'
import type { Finding, Severity } from '@/utils/privacy/types'

const SEVERITY_COLOR: Record<Severity, string> = {
  critical: Colors.error,
  good: Colors.success,
  high: Colors.error,
  low: Colors.gray[300],
  medium: Colors.warning
}

type SSPrivacyFindingListProps = {
  findings: Finding[]
}

export default function SSPrivacyFindingList({
  findings
}: SSPrivacyFindingListProps) {
  return (
    <SSVStack gap="sm">
      {findings.map((finding) => (
        <SSPrivacyFindingRow key={finding.id} finding={finding} />
      ))}
    </SSVStack>
  )
}

function SSPrivacyFindingRow({ finding }: { finding: Finding }) {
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
        <SSText size="sm" style={styles.title}>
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
  title: {
    flexShrink: 1
  }
})
