import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Layout, Sizes, Typography } from '@/styles'
import type { Transaction } from '@/types/models/Transaction'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import { isAutomaticTag } from '@/utils/automaticTags'
import {
  getConfirmations,
  getConfirmationsColorStyle
} from '@/utils/confirmations'
import {
  formatConfirmationsWithBlock,
  formatFiatPrice,
  formatPercentualChange,
  formatTxId
} from '@/utils/format'
import { parseLabel } from '@/utils/parse'
import { getWalletTransactionEffect } from '@/utils/walletOwnership'

import { SSIconIncoming, SSIconOutgoing } from './icons'
import SSAmountDisplay from './SSAmountDisplay'
import SSBrantaLogo from './SSBrantaLogo'
import SSButton from './SSButton'
import SSIconButton from './SSIconButton'
import SSModal from './SSModal'
import SSPressable, { LIST_ITEM_PRESS_DELAY_MS } from './SSPressable'
import SSStyledSatText from './SSStyledSatText'
import SSText from './SSText'
import SSTimeAgoText from './SSTimeAgoText'

type HistoricalFiatUnavailableProps = {
  onOpenFiatSettings: () => void
}

function HistoricalFiatUnavailable({
  onOpenFiatSettings
}: HistoricalFiatUnavailableProps) {
  const [visible, setVisible] = useState(false)

  function closeModal() {
    setVisible(false)
  }

  function openModal() {
    setVisible(true)
  }

  function goToFiatDataSettings() {
    setVisible(false)
    onOpenFiatSettings()
  }

  return (
    <>
      <SSIconButton hitSlop={8} onPress={openModal}>
        <SSText color="muted" size="sm">
          ?
        </SSText>
      </SSIconButton>
      <SSModal onClose={closeModal} visible={visible}>
        <SSVStack gap="md" itemsCenter>
          <SSText size="lg" weight="medium">
            {t('settings.features.fiatData.historicalUnavailable.title')}
          </SSText>
          <SSText color="muted" size="sm">
            {t('settings.features.fiatData.historicalUnavailable.body')}
          </SSText>
          <SSButton
            label={t(
              'settings.features.fiatData.historicalUnavailable.goToSettings'
            )}
            onPress={goToFiatDataSettings}
          />
        </SSVStack>
      </SSModal>
    </>
  )
}

type SSTransactionCardProps = DisplayPreferences & {
  transaction: Transaction
  automaticTags?: string[]
  blockHeight: number
  walletBalance?: number
  onPress: () => void
  onOpenFiatSettings: () => void
  expand: boolean
  style?: StyleProp<ViewStyle>
}

const DEFAULT_STYLE: ViewStyle = {}
const NO_AUTOMATIC_TAGS: string[] = []
const TYPE_ICON_COLOR = Colors.gray[300]

function SSTransactionCard({
  transaction,
  automaticTags = NO_AUTOMATIC_TAGS,
  blockHeight,
  fiatCurrency,
  btcPrice,
  walletBalance,
  onPress,
  onOpenFiatSettings,
  expand,
  style = DEFAULT_STYLE,
  currencyUnit,
  privacyMode,
  useZeroPadding,
  fiatEnabled,
  historicalFiatEnabled
}: SSTransactionCardProps) {
  const confirmedAtBlockHeight =
    typeof transaction.blockHeight === 'number' && transaction.blockHeight > 0
      ? transaction.blockHeight
      : null

  const hasConfirmation = confirmedAtBlockHeight !== null

  const confirmations = hasConfirmation
    ? getConfirmations(confirmedAtBlockHeight, blockHeight)
    : 0

  const confirmationColor = getConfirmationsColorStyle(confirmations)

  const { amount, type } = getWalletTransactionEffect(transaction)
  const parsedLabel = parseLabel(transaction.label || '')
  const { label } = parsedLabel
  const tags = [...new Set([...parsedLabel.tags, ...automaticTags])]
  const payeeName = transaction.branta?.name
  const historyLabel =
    label || payeeName || t('transaction.noLabel').toUpperCase()
  const historyLabelMuted = !label && !payeeName

  const { prices } = transaction
  const oldPrice = historicalFiatEnabled && prices ? prices[fiatCurrency] : null
  const historicalPrice = historicalFiatEnabled
    ? prices?.[fiatCurrency]
    : undefined
  const currentFiatPrice =
    fiatEnabled && btcPrice && btcPrice > 0
      ? formatFiatPrice(Math.abs(amount), btcPrice)
      : ''
  const historicalFiatPrice =
    historicalPrice && historicalPrice > 0
      ? formatFiatPrice(Math.abs(amount), historicalPrice)
      : ''
  const percentChange =
    fiatEnabled &&
    historicalFiatEnabled &&
    btcPrice &&
    btcPrice > 0 &&
    oldPrice &&
    oldPrice > 0
      ? formatPercentualChange(btcPrice, oldPrice)
      : ''

  const balanceDelta = (transaction.received || 0) - (transaction.sent || 0)
  const previousBalance =
    walletBalance !== undefined ? walletBalance - balanceDelta : undefined
  const balancePercentChange =
    walletBalance !== undefined &&
    previousBalance !== undefined &&
    previousBalance > 0 &&
    walletBalance !== previousBalance
      ? formatPercentualChange(walletBalance, previousBalance)
      : ''
  const hasPriceDisplay =
    currentFiatPrice !== '' ||
    historicalFiatPrice !== '' ||
    (historicalFiatEnabled && Boolean(transaction.timestamp))

  const smallView = expand || `${amount}`.length > 10

  return (
    <SSPressable
      onPress={onPress}
      unstable_pressDelay={LIST_ITEM_PRESS_DELAY_MS}
    >
      <SSVStack
        style={[
          {
            paddingBottom: expand ? 6 : 12,
            paddingHorizontal: 0,
            paddingTop: 4
          },
          style
        ]}
        gap="none"
      >
        <SSHStack justifyBetween style={{ alignItems: 'flex-start' }}>
          {transaction.timestamp ? (
            <SSTimeAgoText
              date={new Date(transaction.timestamp)}
              size="xs"
              live={false}
              suffix={formatTxId(transaction.id, 'compact')}
              style={{ flex: 1, marginRight: Layout.hStack.gap.sm }}
            />
          ) : (
            <SSText
              color="muted"
              size="xs"
              numberOfLines={1}
              style={{ flex: 1, marginRight: Layout.hStack.gap.sm }}
            >
              {formatTxId(transaction.id, 'compact')}
            </SSText>
          )}
          <SSHStack gap="none" style={{ flexShrink: 0 }}>
            <SSText size="xs" style={confirmationColor}>
              {hasConfirmation
                ? formatConfirmationsWithBlock(
                    confirmations,
                    confirmedAtBlockHeight
                  )
                : t('bitcoin.confirmations.unconfirmed')}
            </SSText>
          </SSHStack>
        </SSHStack>
        <SSHStack
          justifyBetween
          style={{ alignItems: 'stretch', marginTop: 2 }}
        >
          <SSVStack
            gap="none"
            style={{ flex: 1, justifyContent: 'space-between', minWidth: 0 }}
          >
            <SSVStack gap="none">
              <SSHStack
                gap={smallView ? 'xs' : 'sm'}
                style={{ alignItems: 'center' }}
              >
                {type === 'receive' && (
                  <SSIconIncoming
                    height={smallView ? 12 : 21}
                    width={smallView ? 12 : 21}
                    color={TYPE_ICON_COLOR}
                  />
                )}
                {type === 'send' && (
                  <SSIconOutgoing
                    height={smallView ? 12 : 21}
                    width={smallView ? 12 : 21}
                    color={TYPE_ICON_COLOR}
                  />
                )}
                <SSHStack gap="xxs" style={{ alignItems: 'baseline' }}>
                  <SSAmountDisplay
                    privacyMode={privacyMode}
                    amount={Math.abs(amount)}
                    decimals={0}
                    useZeroPadding={useZeroPadding}
                    currency={currencyUnit}
                    type={type}
                    textSize={smallView ? 'xl' : '4xl'}
                    noColor={false}
                    showSign={false}
                    weight="ultralight"
                    letterSpacing={Typography.amountLetterSpacing.card}
                    unitSize={smallView ? 'xs' : 'sm'}
                  />
                </SSHStack>
              </SSHStack>
              {hasPriceDisplay ? (
                <SSHStack
                  gap="xs"
                  style={{
                    height: smallView ? 14 : 22,
                    marginTop: 2
                  }}
                >
                  {privacyMode ? (
                    <SSText
                      style={{ color: Colors.gray[400] }}
                      size={smallView ? 'xs' : 'sm'}
                    >
                      ••••
                    </SSText>
                  ) : (
                    <>
                      {currentFiatPrice !== '' ? (
                        <SSText
                          style={{ color: Colors.gray[400] }}
                          size={smallView ? 'xs' : 'sm'}
                        >
                          {currentFiatPrice}
                        </SSText>
                      ) : null}
                      <SSText
                        style={{ color: Colors.gray[500] }}
                        size={smallView ? 'xs' : 'sm'}
                      >
                        {fiatCurrency}
                      </SSText>
                      {historicalFiatPrice !== '' ? (
                        <SSText
                          style={{ color: Colors.gray[400] }}
                          size={smallView ? 'xs' : 'sm'}
                        >
                          ({historicalFiatPrice})
                        </SSText>
                      ) : historicalFiatEnabled && transaction.timestamp ? (
                        <HistoricalFiatUnavailable
                          onOpenFiatSettings={onOpenFiatSettings}
                        />
                      ) : null}
                      {!privacyMode && percentChange !== '' ? (
                        <SSText
                          style={{
                            color:
                              percentChange[0] === '+'
                                ? Colors.softBarGreen
                                : Colors.softBarRed
                          }}
                          size={smallView ? 'xs' : 'sm'}
                        >
                          {percentChange}
                        </SSText>
                      ) : null}
                    </>
                  )}
                </SSHStack>
              ) : null}
            </SSVStack>
            <SSHStack gap="xs" style={{ alignItems: 'center', marginTop: 4 }}>
              <SSBrantaLogo
                uri={transaction.branta?.logoUrl}
                style={styles.payeeLogo}
              />
              <SSText
                size={smallView ? 'xxs' : 'xs'}
                style={[
                  styles.label,
                  historyLabelMuted && { color: Colors.gray[500] }
                ]}
                numberOfLines={1}
              >
                {historyLabel}
              </SSText>
            </SSHStack>
          </SSVStack>
          <SSVStack
            gap="none"
            style={{
              alignItems: 'flex-end',
              flexShrink: 0,
              justifyContent: 'space-between',
              marginLeft: Layout.hStack.gap.sm
            }}
          >
            {walletBalance !== undefined ? (
              <SSVStack
                gap="none"
                style={{ alignItems: 'flex-end', marginTop: -2 }}
              >
                <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
                  {privacyMode ? (
                    <SSText
                      size={smallView ? 'xs' : 'sm'}
                      color="muted"
                      style={{
                        lineHeight: Sizes.text.fontSize[smallView ? 'xs' : 'sm']
                      }}
                    >
                      ••••
                    </SSText>
                  ) : (
                    <SSStyledSatText
                      amount={walletBalance}
                      decimals={0}
                      useZeroPadding={useZeroPadding}
                      currency={currencyUnit}
                      type={transaction.type}
                      textSize={smallView ? 'xs' : 'sm'}
                      noColor={false}
                      showSign={false}
                    />
                  )}
                  <SSText color="muted" size={smallView ? 'xs' : 'sm'}>
                    {currencyUnit === 'btc'
                      ? t('bitcoin.btc')
                      : t('bitcoin.sats')}
                  </SSText>
                </SSHStack>
                {!privacyMode && balancePercentChange !== '' ? (
                  <SSText
                    style={[
                      styles.balancePercentChange,
                      {
                        color:
                          balancePercentChange[0] === '+'
                            ? Colors.softBarGreen
                            : Colors.softBarRed,
                        lineHeight:
                          Sizes.text.fontSize[smallView ? 'xxs' : 'xs']
                      }
                    ]}
                    size={smallView ? 'xxs' : 'xs'}
                  >
                    {balancePercentChange}
                  </SSText>
                ) : null}
              </SSVStack>
            ) : (
              <View />
            )}
            <SSHStack gap="xs" style={{ flexShrink: 0, marginTop: 4 }}>
              {tags.length ? (
                tags.map((tag, index) => (
                  <SSText
                    key={index}
                    size={smallView ? 'xxs' : 'xs'}
                    style={[
                      styles.tag,
                      isAutomaticTag(tag) && styles.tagAutomatic
                    ]}
                    uppercase
                    numberOfLines={1}
                  >
                    {tag}
                  </SSText>
                ))
              ) : (
                <SSText
                  size={smallView ? 'xxs' : 'xs'}
                  style={[
                    styles.tag,
                    styles.tagEmpty,
                    { paddingVertical: smallView ? 0 : 2 }
                  ]}
                  uppercase
                  numberOfLines={1}
                >
                  {t('transaction.noTags')}
                </SSText>
              )}
            </SSHStack>
          </SSVStack>
        </SSHStack>
      </SSVStack>
    </SSPressable>
  )
}

const styles = StyleSheet.create({
  balancePercentChange: {
    marginTop: Layout.vStack.gap.xs
  },
  label: {
    flex: 1,
    marginRight: Layout.hStack.gap.sm,
    textAlign: 'left'
  },
  payeeLogo: {
    borderRadius: 4,
    height: 16,
    width: 16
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
  tagEmpty: {
    backgroundColor: Colors.gray[950],
    color: Colors.gray[500]
  }
})

export default SSTransactionCard
