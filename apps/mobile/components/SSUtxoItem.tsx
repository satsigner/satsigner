import { StyleSheet, View } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import type { Utxo } from '@/types/models/Utxo'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import type { AddressExposureRisk } from '@/utils/addressExposure'
import { isAutomaticTag } from '@/utils/automaticTags'
import { satsToFiat } from '@/utils/fiat'
import { formatAddress, formatDate, formatNumber } from '@/utils/format'
import { normalizeUtxoLabelForDisplay, parseLabel } from '@/utils/parse'

import { SSIconExclude, SSIconPlus, SSIconX } from './icons'
import SSExposureBadge from './SSExposureBadge'
import SSIconButton from './SSIconButton'
import SSPressable from './SSPressable'
import SSStyledSatText from './SSStyledSatText'
import SSText from './SSText'
import SSUtxoSizeMeter from './SSUtxoSizeMeter'

const EXCLUDE_ICON_SIZE = 15
const EXCLUDE_HIT_SLOP = 8

type SSUtxoItemProps = Pick<
  DisplayPreferences,
  | 'btcPrice'
  | 'currencyUnit'
  | 'fiatCurrency'
  | 'fiatEnabled'
  | 'useZeroPadding'
> & {
  utxo: Utxo
  selected?: boolean
  largestValue: number
  onToggleSelected?: (utxo: Utxo) => void
  onToggleExcluded?: (utxo: Utxo) => void
  addressIndex?: number
  exposureRisk?: AddressExposureRisk
  mode?: 'select' | 'readonly'
  excluded?: boolean
}

function SSUtxoItem({
  utxo,
  selected = false,
  largestValue,
  onToggleSelected,
  onToggleExcluded,
  addressIndex,
  exposureRisk,
  mode = 'select',
  excluded = false,
  btcPrice,
  currencyUnit,
  fiatCurrency,
  fiatEnabled,
  useZeroPadding
}: SSUtxoItemProps) {
  const parsed = parseLabel(normalizeUtxoLabelForDisplay(utxo.label || ''))
  const { label, tags } = parsed
  const readonly = mode === 'readonly'
  const showFiat = fiatEnabled && btcPrice > 0

  const body = (
    <SSVStack
      gap="xs"
      style={[styles.body, excluded ? styles.bodyExcluded : undefined]}
    >
      <SSHStack justifyBetween style={styles.mainRow}>
        <SSHStack gap="sm" style={styles.details}>
          {readonly ? null : (
            <View
              style={[
                styles.selectIconBase,
                { backgroundColor: selected ? Colors.error : Colors.gray[500] }
              ]}
            >
              {selected ? (
                <SSIconX height={8} width={8} />
              ) : (
                <SSIconPlus height={8} width={8} />
              )}
            </View>
          )}
          <SSVStack gap="xxs">
            <SSHStack gap="xs" style={styles.amountRow}>
              <SSStyledSatText
                amount={utxo.value}
                decimals={0}
                useZeroPadding={useZeroPadding}
                currency={currencyUnit}
                textSize="xl"
                weight="ultralight"
                letterSpacing={Typography.amountLetterSpacing.card}
              />
              <SSText size="xs" color="muted">
                {currencyUnit === 'btc' ? t('bitcoin.btc') : t('bitcoin.sats')}
              </SSText>
            </SSHStack>
            {showFiat ? (
              <SSHStack gap="xs" style={styles.amountRow}>
                <SSText size="sm" style={styles.fiatValue}>
                  {formatNumber(
                    satsToFiat(utxo.value, btcPrice, fiatEnabled),
                    2
                  )}
                </SSText>
                <SSText size="sm" style={styles.fiatCurrency}>
                  {fiatCurrency}
                </SSText>
              </SSHStack>
            ) : null}
          </SSVStack>
        </SSHStack>
        <SSVStack gap="xxs" style={styles.meta}>
          {utxo.addressTo ? (
            <SSHStack gap="xxs" style={styles.amountRow}>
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
          {utxo.timestamp ? (
            <SSText size="xs" style={styles.date}>
              {formatDate(utxo.timestamp)}
            </SSText>
          ) : null}
        </SSVStack>
      </SSHStack>
      <SSHStack justifyBetween gap="sm" style={styles.bottomRow}>
        <SSText
          size="xs"
          numberOfLines={1}
          style={[styles.label, !label && styles.labelMuted]}
        >
          {label || t('utxo.noLabel').toUpperCase()}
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
              style={[styles.tag, isAutomaticTag(tag) && styles.tagAutomatic]}
            >
              {tag}
            </SSText>
          ))}
          {exposureRisk ? (
            <SSExposureBadge risk={exposureRisk} compact />
          ) : null}
        </SSHStack>
      </SSHStack>
    </SSVStack>
  )

  return (
    <View>
      <SSHStack style={{ alignItems: 'stretch' }}>
        {readonly || !onToggleSelected ? (
          body
        ) : (
          <SSPressable
            style={styles.pressable}
            onPress={() => {
              if (excluded && !selected) {
                return
              }
              onToggleSelected(utxo)
            }}
            onLongPress={
              onToggleExcluded ? () => onToggleExcluded(utxo) : undefined
            }
          >
            {body}
          </SSPressable>
        )}
        {onToggleExcluded && !readonly ? (
          <SSIconButton
            hitSlop={EXCLUDE_HIT_SLOP}
            onPress={() => onToggleExcluded(utxo)}
            style={styles.excludeButton}
          >
            <SSIconExclude
              height={EXCLUDE_ICON_SIZE}
              width={EXCLUDE_ICON_SIZE}
              stroke={excluded ? Colors.mainRed : Colors.gray[500]}
            />
          </SSIconButton>
        ) : null}
      </SSHStack>
      <SSUtxoSizeMeter
        size={excluded ? 0 : utxo.value}
        largestSize={largestValue}
        selected={selected}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  addressIndex: {
    color: Colors.gray[400]
  },
  amountRow: {
    alignItems: 'baseline'
  },
  badges: {
    flexShrink: 0
  },
  body: {
    flex: 1,
    paddingHorizontal: '5%',
    paddingVertical: 14
  },
  bodyExcluded: {
    opacity: 0.45
  },
  bottomRow: {
    alignItems: 'center'
  },
  date: {
    alignSelf: 'flex-end',
    color: Colors.gray[300]
  },
  details: {
    alignItems: 'flex-start',
    flexShrink: 1
  },
  excludeButton: {
    justifyContent: 'center',
    paddingRight: '5%'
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
  fiatValue: {
    color: Colors.gray[400]
  },
  label: {
    flex: 1
  },
  labelMuted: {
    color: Colors.gray[500]
  },
  mainRow: {
    alignItems: 'flex-start'
  },
  meta: {
    alignItems: 'flex-end',
    alignSelf: 'flex-start',
    flexShrink: 0
  },
  pressable: {
    flex: 1,
    minWidth: 0
  },
  selectIconBase: {
    alignItems: 'center',
    borderRadius: 10,
    height: 20,
    justifyContent: 'center',
    marginTop: 4,
    width: 20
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
  }
})

export default SSUtxoItem
