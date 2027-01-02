import { StyleSheet } from 'react-native'

import SSPressable, { LIST_ITEM_PRESS_DELAY_MS } from '@/components/SSPressable'
import SSTagChip from '@/components/SSTagChip'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type {
  NetworkLogEntry,
  NetworkLogField,
  NetworkStatus
} from '@/types/models/NetworkLog'

type SSNetworkLogRowProps = {
  entry: NetworkLogEntry
  onPress: (entry: NetworkLogEntry) => void
  visibleFields: NetworkLogField[]
}

const STATUS_COLORS: Record<NetworkStatus, string> = {
  failed: Colors.mainRed,
  pending: Colors.warning,
  success: Colors.mainGreen
}

function SSNetworkLogRow({
  entry,
  onPress,
  visibleFields
}: SSNetworkLogRowProps) {
  const isVisible = (field: NetworkLogField) => visibleFields.includes(field)
  const statusLabel = t(`settings.developer.network.status.${entry.status}`)
  const duration =
    isVisible('duration') && entry.durationMs !== undefined
      ? `(${entry.durationMs} ms)`
      : ''
  const title = [isVisible('event') ? entry.event : '', duration]
    .filter(Boolean)
    .join(' ')
  const tags = [
    isVisible('protocol') && entry.protocol,
    isVisible('method') && entry.method,
    isVisible('method') && entry.operation,
    isVisible('context') && entry.context,
    isVisible('source') &&
      t(`settings.developer.network.source.${entry.source}`)
  ].filter((tag) => typeof tag === 'string')

  return (
    <SSPressable
      accessibilityRole="button"
      onPress={() => onPress(entry)}
      unstable_pressDelay={LIST_ITEM_PRESS_DELAY_MS}
    >
      <SSVStack gap="xs" style={styles.row}>
        {isVisible('time') || isVisible('status') ? (
          <SSHStack justifyBetween>
            <SSText color="muted" size="xs" type="mono">
              {isVisible('time') ? new Date(entry.time).toLocaleString() : ''}
            </SSText>
            {isVisible('status') ? (
              <SSText size="xs" style={{ color: STATUS_COLORS[entry.status] }}>
                {entry.statusCode === undefined
                  ? statusLabel
                  : `${statusLabel} ${entry.statusCode}`}
              </SSText>
            ) : null}
          </SSHStack>
        ) : null}
        {title ? <SSText size="sm">{title}</SSText> : null}
        {isVisible('url') ? (
          <SSText color="muted" size="xs" type="mono">
            {entry.url}
          </SSText>
        ) : null}
        {tags.length > 0 ? (
          <SSHStack gap="xs" style={styles.tags}>
            {tags.map((tag) => (
              <SSTagChip key={tag} tag={tag} />
            ))}
          </SSHStack>
        ) : null}
        {isVisible('error') && entry.error ? (
          <SSText size="xs" style={styles.error}>
            {entry.error}
          </SSText>
        ) : null}
      </SSVStack>
    </SSPressable>
  )
}

const styles = StyleSheet.create({
  error: { color: Colors.mainRed },
  row: {
    borderBottomColor: Colors.gray[800],
    borderBottomWidth: 1,
    paddingVertical: 10
  },
  tags: { flexWrap: 'wrap' }
})

export default SSNetworkLogRow
