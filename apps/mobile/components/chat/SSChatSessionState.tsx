import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'

import SSDetailRow from '@/components/SSDetailRow'
import SSLoader from '@/components/SSLoader'
import SSModal from '@/components/SSModal'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type {
  AgentDetailRow,
  ContextTone,
  SessionStateSummary
} from '@/utils/nostrChatAgent'

const PRESSED_OPACITY = 0.6
const STALE_OPACITY = 0.5
const HIT_SLOP = 6
/** Share of the screen the details may take; the close button stays below. */
const SHEET_MAX_HEIGHT_RATIO = 0.6
/** Small enough to sit beside the xxs line. */
const BUSY_LOADER_SIZE = 16

const TONE_STYLES: Record<ContextTone, { color: string } | undefined> = {
  error: { color: Colors.error },
  normal: undefined,
  warning: { color: Colors.warning }
}

/** The loader follows the line's colour: muted, or the context warning. */
const TONE_LOADER_COLORS: Record<ContextTone, string> = {
  error: Colors.error,
  normal: Colors.gray[300],
  warning: Colors.warning
}

type SSChatSessionStateLineProps = {
  summary: SessionStateSummary
  onPress: () => void
}

/**
 * Compact session status strip below the chat navigation header:
 * line 1 shows model · thinking (with the busy loader inline when working),
 * line 2 shows context share · session spend · agent balance.
 * A document with nothing for either line falls back to a label that opens
 * the details sheet.
 */
function SSChatSessionStateLine({
  summary,
  onPress
}: SSChatSessionStateLineProps) {
  const hasModel = summary.modelLine.length > 0
  const hasMetrics = summary.metricsLine.length > 0
  const primaryText = hasModel
    ? summary.modelLine
    : hasMetrics
      ? summary.metricsLine
      : t('nostrIdentity.chat.agent.title')
  const primaryToneStyle =
    !hasModel && hasMetrics ? TONE_STYLES[summary.contextTone] : undefined
  const secondaryText = hasModel && hasMetrics ? summary.metricsLine : undefined

  return (
    <SSPressable
      accessibilityRole="button"
      accessibilityLabel={
        summary.busy
          ? `${t('nostrIdentity.chat.agent.open')}, ${t('nostrIdentity.chat.agent.working')}`
          : t('nostrIdentity.chat.agent.open')
      }
      activeOpacity={PRESSED_OPACITY}
      hitSlop={HIT_SLOP}
      onPress={onPress}
      style={[styles.bar, summary.stale && styles.stale]}
    >
      <SSVStack gap="none" itemsCenter style={styles.lines}>
        <SSHStack gap="xs" style={styles.line}>
          <View style={styles.loaderSlot}>
            {summary.busy ? (
              <SSLoader
                size={BUSY_LOADER_SIZE}
                color={TONE_LOADER_COLORS[summary.contextTone]}
              />
            ) : null}
          </View>
          <SSText
            size={secondaryText ? 'xs' : 'xxs'}
            color="muted"
            numberOfLines={1}
            center
            style={[styles.lineText, primaryToneStyle]}
          >
            {primaryText}
          </SSText>
          <View style={styles.loaderSlot} />
        </SSHStack>
        {secondaryText ? (
          <SSText
            size="xxs"
            color="muted"
            numberOfLines={1}
            center
            style={[styles.lineText, TONE_STYLES[summary.contextTone]]}
          >
            {secondaryText}
          </SSText>
        ) : null}
      </SSVStack>
    </SSPressable>
  )
}

type SSChatSessionStateSheetProps = {
  visible: boolean
  rows: AgentDetailRow[]
  summary: SessionStateSummary
  sharedModel: boolean
  onClose: () => void
}

/** Everything the agent reported for this session. Read only. */
function SSChatSessionStateSheet({
  visible,
  rows,
  summary,
  sharedModel,
  onClose
}: SSChatSessionStateSheetProps) {
  const { height } = useWindowDimensions()
  return (
    <SSModal
      visible={visible}
      title={t('nostrIdentity.chat.agent.title')}
      label={t('common.close')}
      onClose={onClose}
    >
      <ScrollView
        style={[styles.sheet, { maxHeight: height * SHEET_MAX_HEIGHT_RATIO }]}
      >
        <SSVStack gap="sm">
          <SSVStack gap="none">
            {rows.map((row) => (
              <SSDetailRow key={row.key} label={row.label} value={row.value} />
            ))}
          </SSVStack>
          {summary.stale ? (
            <SSText size="xs" color="muted">
              {t('nostrIdentity.chat.agent.stale', {
                updated: summary.updated
              })}
            </SSText>
          ) : null}
          {sharedModel ? (
            <SSText size="xs" color="muted">
              {t('nostrIdentity.chat.agent.sharedModel')}
            </SSText>
          ) : null}
          {summary.lowBalance ? (
            <SSText size="xs" style={styles.warning}>
              {t('nostrIdentity.chat.agent.lowBalance')}
            </SSText>
          ) : null}
          <SSText size="xs" color="muted">
            {t('nostrIdentity.chat.agent.reportedByAgent')}
          </SSText>
        </SSVStack>
      </ScrollView>
    </SSModal>
  )
}

const styles = StyleSheet.create({
  bar: {
    alignSelf: 'stretch',
    borderBottomColor: Colors.gray[900],
    borderBottomWidth: 1,
    paddingBottom: 6,
    paddingHorizontal: 12,
    paddingTop: 2
  },
  line: {
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%'
  },
  lineText: {
    flexShrink: 1
  },
  lines: {
    gap: 2,
    width: '100%'
  },
  loaderSlot: {
    alignItems: 'center',
    height: BUSY_LOADER_SIZE,
    justifyContent: 'center',
    width: BUSY_LOADER_SIZE
  },
  sheet: {
    alignSelf: 'stretch'
  },
  stale: {
    opacity: STALE_OPACITY
  },
  warning: {
    color: Colors.warning
  }
})

export { SSChatSessionStateLine, SSChatSessionStateSheet }
