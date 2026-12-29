import { Slider } from '@miblanchard/react-native-slider'
import { useState } from 'react'
import { StyleSheet } from 'react-native'

import { DUST_LIMIT } from '@/constants/btc'
import { PRIVACY_MASK } from '@/constants/privacy'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import { satsToFiat as convertSatsToFiat, fiatToSats } from '@/utils/fiat'
import { formatNumber } from '@/utils/format'

import SSNumberGhostInput from './SSNumberGhostInput'
import SSText from './SSText'

type SSAmountInputProps = Pick<
  DisplayPreferences,
  'btcPrice' | 'fiatCurrency' | 'fiatEnabled' | 'privacyMode'
> & {
  min?: number
  max: number
  value: number
  remainingSats?: number
  onValueChange: (value: number) => void
}

function SSAmountInput({
  min = DUST_LIMIT,
  max,
  value,
  remainingSats,
  privacyMode,
  onValueChange,
  btcPrice,
  fiatCurrency,
  fiatEnabled
}: SSAmountInputProps) {
  const [localValue, setLocalValue] = useState(value)
  // The slider throws when its range runs backwards, which happens whenever
  // the balance is below the minimum amount.
  const sliderMax = Math.max(min, max)
  const [amountMode, setAmountMode] = useState<'sats' | 'fiat'>('sats')

  function satsToFiat(sats: number) {
    return convertSatsToFiat(sats, btcPrice, fiatEnabled)
  }

  const [localFiatValue, setLocalFiatValue] = useState(() => satsToFiat(value))

  const [syncedValue, setSyncedValue] = useState(value)
  if (value !== syncedValue) {
    setSyncedValue(value)
    if (value !== localValue) {
      setLocalValue(value)
      setLocalFiatValue(satsToFiat(value))
    }
  }

  function handleSatsChange(text: string) {
    const sats = Number(text)
    setLocalValue(sats)
    setLocalFiatValue(satsToFiat(sats))
    onValueChange(sats)
  }

  function handleFiatChange(text: string) {
    const fiat = Number(text)
    if (Number.isNaN(fiat) || !btcPrice || btcPrice <= 0) {
      return
    }
    const sats = Math.max(min, Math.min(max, fiatToSats(fiat, btcPrice)))
    setLocalFiatValue(fiat)
    setLocalValue(sats)
    onValueChange(sats)
  }

  function handleSwitchToFiat() {
    setLocalFiatValue(satsToFiat(localValue))
    setAmountMode('fiat')
  }

  function handleSwitchToSats() {
    setAmountMode('sats')
  }

  const fiatMin = btcPrice > 0 ? satsToFiat(min) : 0
  const fiatMax = btcPrice > 0 ? satsToFiat(max) : 0
  const canSwitchMode = btcPrice > 0

  return (
    <SSVStack gap="none">
      {amountMode === 'sats' ? (
        <SSNumberGhostInput
          min={min}
          max={max}
          suffix={t('bitcoin.sats')}
          allowDecimal={false}
          value={String(localValue)}
          onChangeText={handleSatsChange}
        />
      ) : (
        <SSNumberGhostInput
          min={fiatMin}
          max={fiatMax}
          suffix={fiatCurrency}
          allowDecimal
          value={String(localFiatValue.toFixed(2))}
          onChangeText={handleFiatChange}
        />
      )}
      <SSHStack gap="xs" style={{ justifyContent: 'center' }}>
        {amountMode === 'sats' ? (
          <SSText
            color="muted"
            size="lg"
            onPress={
              canSwitchMode && !privacyMode ? handleSwitchToFiat : undefined
            }
            style={
              canSwitchMode && !privacyMode ? styles.switchable : undefined
            }
          >
            {privacyMode
              ? `${PRIVACY_MASK} ${fiatCurrency}`
              : `${formatNumber(satsToFiat(localValue), 2)} ${fiatCurrency}`}
          </SSText>
        ) : (
          <SSText
            color="muted"
            size="lg"
            onPress={privacyMode ? undefined : handleSwitchToSats}
            style={privacyMode ? undefined : styles.switchable}
          >
            {privacyMode
              ? `${PRIVACY_MASK} ${t('bitcoin.sats')}`
              : `${formatNumber(localValue, 0)} ${t('bitcoin.sats')}`}
          </SSText>
        )}
      </SSHStack>
      <SSHStack justifyBetween>
        <SSHStack style={{ justifyContent: 'center' }} gap="xs">
          <SSText>
            {privacyMode && min > 0 ? PRIVACY_MASK : formatNumber(min, 0)}
          </SSText>
          <SSText color="muted">{t('bitcoin.sats')}</SSText>
        </SSHStack>
        {remainingSats !== undefined && (
          <SSHStack style={{ justifyContent: 'center' }} gap="xs">
            <SSText color="muted">
              {t('common.remaining')}{' '}
              {privacyMode
                ? PRIVACY_MASK
                : formatNumber(remainingSats - localValue, 0)}{' '}
              {t('bitcoin.sats')}
            </SSText>
          </SSHStack>
        )}
        <SSHStack style={{ justifyContent: 'center' }} gap="xs">
          <SSText>{privacyMode ? PRIVACY_MASK : formatNumber(max, 0)}</SSText>
          <SSText color="muted">{t('bitcoin.sats')}</SSText>
        </SSHStack>
      </SSHStack>
      <Slider
        minimumValue={min}
        maximumValue={sliderMax}
        disabled={max <= min}
        value={Math.min(localValue, sliderMax)}
        onValueChange={(value) => {
          const [sats] = value
          setLocalValue(sats)
          setLocalFiatValue(satsToFiat(sats))
        }}
        onSlidingComplete={(value) => onValueChange(value[0])}
        trackStyle={styles.track}
        thumbStyle={styles.thumb}
        minimumTrackTintColor={Colors.white}
        maximumTrackTintColor={Colors.gray[600]}
        thumbTintColor={Colors.white}
        step={1}
      />
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  switchable: {
    textDecorationLine: 'underline'
  },
  thumb: {
    borderRadius: 11,
    height: 22,
    width: 22
  },
  track: {
    borderRadius: 6,
    height: 12
  }
})

export default SSAmountInput
