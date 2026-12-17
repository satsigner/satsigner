import { StyleSheet, View } from 'react-native'

import { PRIVACY_MASK } from '@/constants/privacy'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Layout, Typography } from '@/styles'
import type { Utxo } from '@/types/models/Utxo'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import { isAutomaticTag } from '@/utils/automaticTags'
import { satsToFiat } from '@/utils/fiat'
import { formatAddress, formatNumber } from '@/utils/format'
import { normalizeUtxoLabelForDisplay, parseLabel } from '@/utils/parse'
import { utxoAmountTextSize } from '@/utils/utxoAmountTextSize'

import { SSIconExclude } from './icons'
import SSAmountDisplay from './SSAmountDisplay'
import SSIconButton from './SSIconButton'
import SSPressable, { LIST_ITEM_PRESS_DELAY_MS } from './SSPressable'
import SSText from './SSText'
import SSTimeAgoText from './SSTimeAgoText'
import SSUtxoBar from './SSUtxoBar'

const EXCLUDE_ICON_SIZE = 15
const EXCLUDE_HIT_SLOP = 8

type SSUtxoCardProps = Pick<
  DisplayPreferences,
  | 'btcPrice'
  | 'currencyUnit'
  | 'fiatCurrency'
  | 'fiatEnabled'
  | 'privacyMode'
  | 'useZeroPadding'
> & {
  utxo: Utxo
  totalBalance?: number
  addressIndex?: number
  excluded?: boolean
  onPress: () => void
  onToggleExcluded: () => void
}

function SSUtxoCard({
  utxo,
  totalBalance,
  addressIndex,
  excluded = false,
  onPress,
  onToggleExcluded,
  btcPrice,
  currencyUnit,
  fiatCurrency,
  fiatEnabled,
  privacyMode,
  useZeroPadding
}: SSUtxoCardProps) {
  const amountTextSize = utxoAmountTextSize(utxo.value)
  const parsed = parseLabel(normalizeUtxoLabelForDisplay(utxo.label || ''))
  const displayLabel = parsed.label
  const { tags } = parsed
  const showFiat = fiatEnabled && btcPrice > 0

  return (
    <View>
      {totalBalance !== undefined && totalBalance > 0 ? (
        <SSUtxoBar
          utxoValue={excluded ? 0 : utxo.value}
          totalBalance={totalBalance}
          style={excluded ? styles.barExcluded : undefined}
        />
      ) : null}
      <SSPressable
        style={styles.body}
        unstable_pressDelay={LIST_ITEM_PRESS_DELAY_MS}
        onPress={onPress}
        onLongPress={onToggleExcluded}
      >
        <SSVStack gap="xs" style={styles.content}>
          <SSHStack justifyBetween style={styles.topRow}>
            <View style={[styles.topLeft, excluded && styles.contentExcluded]}>
              {utxo.timestamp ? (
                <SSTimeAgoText
                  date={new Date(utxo.timestamp)}
                  size="xs"
                  live={false}
                />
              ) : null}
            </View>
            <SSHStack gap="sm" style={styles.topRight}>
              {utxo.addressTo ? (
                <SSHStack
                  gap="xxs"
                  style={[
                    styles.addressRow,
                    excluded && styles.contentExcluded
                  ]}
                >
                  <SSText type="mono" size="xs" color="muted">
                    {formatAddress(utxo.addressTo)}
                  </SSText>
                  {typeof addressIndex === 'number' ? (
                    <SSText size="xs" style={styles.addressIndex}>
                      ({addressIndex})
                    </SSText>
                  ) : null}
                </SSHStack>
              ) : null}
              <SSIconButton
                hitSlop={EXCLUDE_HIT_SLOP}
                onPress={onToggleExcluded}
                style={styles.excludeButton}
              >
                <SSIconExclude
                  height={EXCLUDE_ICON_SIZE}
                  width={EXCLUDE_ICON_SIZE}
                  stroke={excluded ? Colors.mainRed : Colors.gray[500]}
                />
              </SSIconButton>
            </SSHStack>
          </SSHStack>

          <SSVStack
            gap="none"
            style={excluded ? styles.contentExcluded : undefined}
          >
            <SSHStack gap="xxs" style={styles.amountRow}>
              <SSAmountDisplay
                privacyMode={privacyMode}
                amount={utxo.value}
                decimals={0}
                useZeroPadding={useZeroPadding}
                currency={currencyUnit}
                textSize={amountTextSize}
                weight="ultralight"
                letterSpacing={Typography.amountLetterSpacing.card}
                unitSize={amountTextSize === '3xl' ? 'sm' : 'xs'}
                unitStyle={styles.unit}
              />
            </SSHStack>
            {showFiat ? (
              <SSHStack gap="xs" style={styles.fiatRow}>
                {privacyMode ? (
                  <SSText size="sm" style={styles.fiatValue}>
                    {PRIVACY_MASK}
                  </SSText>
                ) : (
                  <>
                    <SSText size="sm" style={styles.fiatValue}>
                      {formatNumber(
                        satsToFiat(utxo.value, btcPrice, fiatEnabled),
                        2
                      )}
                    </SSText>
                    <SSText size="sm" style={styles.fiatCurrency}>
                      {fiatCurrency}
                    </SSText>
                  </>
                )}
              </SSHStack>
            ) : null}
          </SSVStack>

          <SSHStack justifyBetween gap="sm" style={styles.bottomRow}>
            <SSText
              size="xs"
              numberOfLines={1}
              style={[
                styles.label,
                !displayLabel && styles.labelMuted,
                excluded && styles.contentExcluded
              ]}
            >
              {displayLabel || t('utxo.noLabel').toUpperCase()}
            </SSText>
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
              {tags.map((tag, index) => (
                <SSText
                  key={`${index}-${tag}`}
                  size="xs"
                  numberOfLines={1}
                  style={[
                    styles.tag,
                    isAutomaticTag(tag) && styles.tagAutomatic,
                    excluded && styles.contentExcluded
                  ]}
                >
                  {tag}
                </SSText>
              ))}
            </SSHStack>
          </SSHStack>
        </SSVStack>
      </SSPressable>
    </View>
  )
}

const styles = StyleSheet.create({
  addressIndex: {
    color: Colors.gray[400]
  },
  addressRow: {
    alignItems: 'baseline'
  },
  amountRow: {
    alignItems: 'baseline'
  },
  badges: {
    flexShrink: 0
  },
  barExcluded: {
    opacity: 0.35
  },
  body: {
    flex: 1
  },
  bottomRow: {
    alignItems: 'center',
    marginTop: 2
  },
  content: {
    alignItems: 'stretch',
    flex: 1,
    paddingBottom: 12,
    paddingTop: 10
  },
  contentExcluded: {
    opacity: 0.45
  },
  excludeButton: {
    justifyContent: 'center',
    paddingLeft: 4
  },
  excludedBadge: {
    borderColor: Colors.mainRed,
    borderRadius: 4,
    borderWidth: 1,
    color: Colors.mainRed,
    paddingHorizontal: 5,
    paddingVertical: 1
  },
  fiatCurrency: {
    color: Colors.gray[500]
  },
  fiatRow: {
    alignItems: 'baseline',
    marginTop: 2
  },
  fiatValue: {
    color: Colors.gray[400]
  },
  label: {
    flex: 1,
    marginRight: Layout.hStack.gap.sm,
    textAlign: 'left'
  },
  labelMuted: {
    color: Colors.gray[500]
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
  },
  topLeft: {
    flex: 1,
    marginRight: Layout.hStack.gap.sm
  },
  topRight: {
    alignItems: 'center',
    flexShrink: 0
  },
  topRow: {
    alignItems: 'center'
  },
  unit: {
    textTransform: 'lowercase'
  }
})

export default SSUtxoCard
