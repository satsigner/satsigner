import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import SSDashboardAmount from '@/components/dashboard/SSDashboardAmount'
import SSDashboardAmountSentence from '@/components/dashboard/SSDashboardAmountSentence'
import SSDashboardBar from '@/components/dashboard/SSDashboardBar'
import SSDashboardCard from '@/components/dashboard/SSDashboardCard'
import SSDashboardChip from '@/components/dashboard/SSDashboardChip'
import SSDashboardGrid from '@/components/dashboard/SSDashboardGrid'
import SSDashboardKicker from '@/components/dashboard/SSDashboardKicker'
import SSDashboardMeta from '@/components/dashboard/SSDashboardMeta'
import SSDashboardQuickActions from '@/components/dashboard/SSDashboardQuickActions'
import type { DashboardQuickActionItem } from '@/components/dashboard/SSDashboardQuickActions'
import SSDashboardStat from '@/components/dashboard/SSDashboardStat'
import SSDashboardWidgetHeader from '@/components/dashboard/SSDashboardWidgetHeader'
import {
  SSIconBitcoin,
  SSIconCalendar,
  SSIconChatBubble,
  SSIconECash,
  SSIconLightning,
  SSIconLock,
  SSIconNostr,
  SSIconPlus,
  SSIconQR,
  SSIconScan,
  SSIconTriangle
} from '@/components/icons'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import {
  DASHBOARD_ATTENTION_COLOR,
  DASHBOARD_ATTENTION_HAIRLINE,
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE_STRONG,
  DASHBOARD_LIVE_DOT_COLOR,
  DASHBOARD_TEXT_FAINT,
  DASHBOARD_TEXT_PRIMARY
} from '@/constants/dashboard'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { SignerDashboardData, SignerLayerKey } from '@/types/ui/dashboard'
import {
  AMOUNT_SLOT,
  buildSignerDashboardWidgets,
  countActiveSignerLayers,
  countSignerActionableAlerts,
  formatFiatValue,
  plainAmount,
  resolveSignerNostrRoute,
  resolveSignerQuickActionRoute,
  SIGNER_LAYER_ROUTES,
  splitFiatAmount,
  splitSatsAmount
} from '@/utils/dashboardData'
import type { SignerWidgetDescriptor } from '@/utils/dashboardData'
import { planDashboardLayout } from '@/utils/dashboardLayout'

const WIDGET_ICON_SIZE = 14
const CHIP_ICON_SIZE = 12
const LOCK_ICON_SIZE = 11
const SETUP_ICON_SIZE = 18
const PLUS_ICON_SIZE = 9
const PLUS_ICON_OPACITY = 0.35
const SETUP_PITCH_MIN_HEIGHT = 28
const PRIMARY_ACTION_HEIGHT = 44
const META_SEPARATOR = '  ·  '
const MAX_MINT_DOTS = 8

type SSSignerDashboardProps = {
  data: SignerDashboardData
  layoutKey?: string
  onNavigate?: (route: Href) => void
  onScan?: () => void
}

function getLayerLabel(layer: SignerLayerKey): string {
  const labels: Record<SignerLayerKey, string> = {
    ark: t('navigation.item.ark'),
    bitcoin: t('navigation.item.bitcoin'),
    ecash: t('navigation.item.ecash'),
    lightning: t('navigation.item.lightning'),
    nostr: t('navigation.item.nostr')
  }
  return labels[layer]
}

function getLayerPitch(layer: SignerLayerKey): string {
  const pitches: Record<SignerLayerKey, string> = {
    ark: t('dashboard.signer.setupArk'),
    bitcoin: t('dashboard.signer.onboardingCta'),
    ecash: t('dashboard.signer.setupEcash'),
    lightning: t('dashboard.signer.setupLightning'),
    nostr: t('dashboard.signer.setupNostr')
  }
  return pitches[layer]
}

function renderLayerIcon(layer: SignerLayerKey, size = WIDGET_ICON_SIZE) {
  if (layer === 'bitcoin') {
    return <SSIconBitcoin width={size} height={size} />
  }
  if (layer === 'ark') {
    return <SSIconTriangle width={size} height={size} />
  }
  if (layer === 'ecash') {
    return <SSIconECash width={size} height={size} />
  }
  if (layer === 'lightning') {
    return <SSIconLightning width={size} height={size} />
  }
  return <SSIconNostr width={size} height={size} />
}

function StatusDot({ live }: { live: boolean }) {
  return (
    <View
      style={[styles.statusDot, live ? styles.statusLive : styles.statusIdle]}
    />
  )
}

function SSSignerDashboard({
  data,
  layoutKey = 'signer-live',
  onNavigate,
  onScan
}: SSSignerDashboardProps) {
  const widgets = buildSignerDashboardWidgets(data)
  const bands = planDashboardLayout(widgets)
  const activeLayersCount = countActiveSignerLayers(data)
  const alertCount = countSignerActionableAlerts(data)
  const sats = (amount: number) =>
    splitSatsAmount(
      amount,
      data.privacyMode,
      data.currencyUnit,
      data.useZeroPadding
    )

  function openRoute(route?: Href) {
    if (route && onNavigate) {
      onNavigate(route)
    }
  }

  function renderWidget(widget: SignerWidgetDescriptor) {
    const onPress = widget.route ? () => openRoute(widget.route) : undefined

    if (widget.kind === 'onboarding') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.onboarding}>
            <SSDashboardWidgetHeader
              icon={renderLayerIcon('bitcoin')}
              label={t('dashboard.signer.onboardingKicker')}
            />
            <View style={styles.onboardingCopy}>
              <SSText size="3xl" weight="light" style={styles.title}>
                {t('dashboard.signer.onboardingTitle')}
              </SSText>
              <SSDashboardMeta>
                {t('dashboard.signer.onboardingDescription')}
              </SSDashboardMeta>
            </View>
            <SSDashboardChip solid style={styles.primaryAction}>
              <SSText
                uppercase
                size="sm"
                weight="medium"
                style={styles.primaryActionLabel}
              >
                {t('dashboard.signer.onboardingCta')}
              </SSText>
            </SSDashboardChip>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'layerSetup' && widget.layer) {
      return (
        <SSDashboardCard
          accessibilityLabel={`${t('dashboard.signer.setupLayer')} ${getLayerLabel(widget.layer)}`}
          onPress={onPress}
          tone={widget.tone}
        >
          <View style={styles.setupTile}>
            <View style={styles.setupTop}>
              {renderLayerIcon(widget.layer, SETUP_ICON_SIZE)}
              <View style={styles.setupPlus}>
                <SSIconPlus width={PLUS_ICON_SIZE} height={PLUS_ICON_SIZE} />
              </View>
            </View>
            <View style={styles.setupCopy}>
              <SSText size="lg" weight="light">
                {getLayerLabel(widget.layer)}
              </SSText>
              <View style={styles.setupPitch}>
                <SSDashboardMeta numberOfLines={2}>
                  {getLayerPitch(widget.layer)}
                </SSDashboardMeta>
              </View>
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'unifiedBalance') {
      const layerBreakdown = [
        data.bitcoin.active
          ? {
              color: Colors.white,
              key: 'bitcoin',
              label: t('navigation.item.bitcoin'),
              sats: data.bitcoin.balanceSats
            }
          : null,
        data.ark.active
          ? {
              color: Colors.gray[200],
              key: 'ark',
              label: t('navigation.item.ark'),
              sats: data.ark.totalSats
            }
          : null,
        data.lightning.active && data.lightning.includedInTotal
          ? {
              color: Colors.gray[400],
              key: 'lightning',
              label: t('navigation.item.lightning'),
              sats: data.lightning.balanceSats
            }
          : null,
        data.ecash.active && data.ecash.includedInTotal
          ? {
              color: Colors.gray[500],
              key: 'ecash',
              label: t('navigation.item.ecash'),
              sats: data.ecash.balanceSats
            }
          : null
      ].filter((item) => item !== null)

      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetween}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                label={t('dashboard.signer.unifiedBalance')}
                trailing={
                  data.network !== 'bitcoin' && (
                    <View style={styles.networkBadge}>
                      <SSDashboardMeta tone="faint">
                        {data.network.toUpperCase()}
                      </SSDashboardMeta>
                    </View>
                  )
                }
              />
              <View style={styles.amountBlock}>
                <SSDashboardAmount
                  amount={sats(data.totalBalanceSats)}
                  variant="hero"
                />
                <SSDashboardAmount
                  amount={splitFiatAmount(
                    data.totalBalanceSats,
                    data.btcPrice,
                    data.fiatCurrency,
                    data.privacyMode
                  )}
                  variant="secondary"
                />
              </View>
            </View>

            {layerBreakdown.length > 1 && (
              <View style={styles.allocationBlock}>
                {!data.privacyMode && data.totalBalanceSats > 0 && (
                  <SSDashboardBar
                    height={5}
                    segments={layerBreakdown.map((item) => ({
                      color: item.color,
                      key: item.key,
                      value: item.sats
                    }))}
                  />
                )}
                <View style={styles.ledger}>
                  {layerBreakdown.map((item) => (
                    <View key={item.key} style={styles.ledgerRow}>
                      <View style={styles.ledgerLabelRow}>
                        <View
                          style={[
                            styles.legendSwatch,
                            { backgroundColor: item.color }
                          ]}
                        />
                        <SSDashboardKicker>{item.label}</SSDashboardKicker>
                      </View>
                      <View style={styles.ledgerAmounts}>
                        <SSDashboardAmount
                          amount={sats(item.sats)}
                          variant="compact"
                        />
                        {data.btcPrice > 0 && (
                          <SSDashboardMeta tone="faint">
                            {formatFiatValue(
                              item.sats,
                              data.btcPrice,
                              data.fiatCurrency,
                              data.privacyMode
                            )}
                          </SSDashboardMeta>
                        )}
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {(data.watchOnlyBalanceSats > 0 ||
              data.excludedPasswordProtectedCount > 0) && (
              <View style={styles.footnotes}>
                {data.watchOnlyBalanceSats > 0 && (
                  <SSDashboardAmountSentence
                    amount={sats(data.watchOnlyBalanceSats)}
                    template={t('dashboard.signer.watchOnlyNote', {
                      amount: AMOUNT_SLOT
                    })}
                  />
                )}
                {data.excludedPasswordProtectedCount > 0 && (
                  <View style={styles.inlineRow}>
                    <SSIconLock
                      width={LOCK_ICON_SIZE}
                      height={LOCK_ICON_SIZE}
                    />
                    <SSDashboardMeta tone="faint">
                      {t('dashboard.signer.passwordProtectedExcluded', {
                        count: data.excludedPasswordProtectedCount
                      })}
                    </SSDashboardMeta>
                  </View>
                )}
              </View>
            )}
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'statLayers') {
      return (
        <SSDashboardCard tone={widget.tone}>
          <SSDashboardStat
            amount={plainAmount(activeLayersCount)}
            label={t('dashboard.signer.activeLayers')}
          />
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'statAlerts') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSDashboardStat
            amount={plainAmount(alertCount)}
            attention={alertCount > 0}
            label={
              alertCount > 0
                ? t('dashboard.signer.attentionNeeded')
                : t('dashboard.signer.allClear')
            }
          />
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'bitcoin') {
      const confirmedSats = Math.max(
        0,
        data.bitcoin.balanceSats - data.bitcoin.mempoolPendingSats
      )
      const exposedAddressCount = data.bitcoin.exposedAddressCount ?? 0
      const exposedSats = data.bitcoin.exposedSats ?? 0
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                icon={renderLayerIcon('bitcoin')}
                label={t('navigation.item.bitcoin')}
                trailing={
                  exposedAddressCount > 0 ? (
                    <View style={styles.attentionPill}>
                      <SSText
                        uppercase
                        size="xxs"
                        weight="medium"
                        style={styles.attentionText}
                      >
                        {t('dashboard.signer.exposedKeysCount', {
                          count: exposedAddressCount
                        })}
                      </SSText>
                    </View>
                  ) : (
                    t('dashboard.signer.accountsCount', {
                      count: data.bitcoin.accountCount
                    })
                  )
                }
              />
              <SSDashboardAmount amount={sats(data.bitcoin.balanceSats)} />
              {data.bitcoin.mempoolPendingSats > 0 && !data.privacyMode && (
                <SSDashboardBar
                  segments={[
                    {
                      color: Colors.gray[200],
                      key: 'confirmed',
                      value: confirmedSats
                    },
                    {
                      color: DASHBOARD_ATTENTION_COLOR,
                      key: 'mempool',
                      value: data.bitcoin.mempoolPendingSats
                    }
                  ]}
                />
              )}
            </View>
            <View style={styles.details}>
              {data.bitcoin.topAccountName && (
                <SSDashboardMeta tone="secondary" numberOfLines={1}>
                  {data.bitcoin.topAccountName}
                </SSDashboardMeta>
              )}
              {exposedSats > 0 && (
                <SSDashboardAmountSentence
                  attention
                  amount={sats(exposedSats)}
                  template={t('dashboard.signer.exposedKeysAmount', {
                    amount: AMOUNT_SLOT
                  })}
                />
              )}
              {data.bitcoin.mempoolPendingSats > 0 && (
                <SSDashboardAmountSentence
                  attention
                  amount={sats(data.bitcoin.mempoolPendingSats)}
                  template={t('dashboard.signer.mempoolPending', {
                    amount: AMOUNT_SLOT
                  })}
                />
              )}
              <SSDashboardMeta tone="faint">
                {[
                  t('dashboard.signer.utxosCount', {
                    count: data.bitcoin.utxoCount
                  }),
                  data.bitcoin.syncingCount > 0
                    ? t('dashboard.signer.syncing')
                    : null
                ]
                  .filter((part) => part !== null)
                  .join(META_SEPARATOR)}
              </SSDashboardMeta>
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'ark') {
      const hasArkBreakdown =
        data.ark.pendingSats > 0 ||
        data.ark.needsRefreshSats > 0 ||
        data.ark.onchainSats > 0
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                icon={renderLayerIcon('ark')}
                label={t('navigation.item.ark')}
                trailing={t('dashboard.signer.vtxosCount', {
                  count: data.ark.vtxoCount
                })}
              />
              <SSDashboardAmount amount={sats(data.ark.totalSats)} />
              {hasArkBreakdown && !data.privacyMode && (
                <SSDashboardBar
                  segments={[
                    {
                      color: Colors.gray[200],
                      key: 'spendable',
                      value: data.ark.spendableSats
                    },
                    {
                      color: Colors.gray[300],
                      key: 'onchain',
                      value: data.ark.onchainSats
                    },
                    {
                      color: Colors.gray[500],
                      key: 'pending',
                      value: data.ark.pendingSats
                    },
                    {
                      color: DASHBOARD_ATTENTION_COLOR,
                      key: 'refresh',
                      value: data.ark.needsRefreshSats
                    }
                  ]}
                />
              )}
            </View>
            <View style={styles.details}>
              {data.ark.pendingSats > 0 && (
                <SSDashboardAmountSentence
                  amount={sats(data.ark.pendingSats)}
                  template={t('dashboard.signer.pendingAmount', {
                    amount: AMOUNT_SLOT
                  })}
                />
              )}
              {data.ark.boardingSats > 0 && (
                <SSDashboardAmountSentence
                  amount={sats(data.ark.boardingSats)}
                  template={t('dashboard.signer.arkBoarding', {
                    amount: AMOUNT_SLOT
                  })}
                />
              )}
              {data.ark.needsRefreshSats > 0 && (
                <SSDashboardAmountSentence
                  attention
                  amount={sats(data.ark.needsRefreshSats)}
                  template={t('dashboard.signer.arkNeedsRefresh', {
                    amount: AMOUNT_SLOT
                  })}
                />
              )}
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'ecash') {
      const visibleDots = data.ecash.mintStatuses.slice(0, MAX_MINT_DOTS)
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                icon={renderLayerIcon('ecash')}
                label={t('navigation.item.ecash')}
                trailing={t('dashboard.signer.mintsCount', {
                  count: data.ecash.mintCount
                })}
              />
              <SSDashboardAmount amount={sats(data.ecash.balanceSats)} />
            </View>
            <View style={styles.details}>
              <View style={styles.inlineRow}>
                {visibleDots.length > 0 && (
                  <View style={styles.mintDots}>
                    {visibleDots.map((live, index) => (
                      <StatusDot key={index} live={live} />
                    ))}
                  </View>
                )}
                <SSDashboardMeta>
                  {t('dashboard.signer.mintsOnline', {
                    connected: data.ecash.connectedMints,
                    count: data.ecash.mintCount,
                    total: data.ecash.mintCount
                  })}
                </SSDashboardMeta>
              </View>
              {!data.ecash.includedInTotal && (
                <SSDashboardMeta tone="faint">
                  {t('dashboard.signer.mainnetOnlyNote', {
                    network: data.network
                  })}
                </SSDashboardMeta>
              )}
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'lightning') {
      const hasLiquidity =
        data.lightning.localBalanceSats > 0 ||
        data.lightning.remoteBalanceSats > 0
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                icon={renderLayerIcon('lightning')}
                label={t('navigation.item.lightning')}
                trailing={<StatusDot live={data.lightning.isConnected} />}
              />
              <SSDashboardAmount amount={sats(data.lightning.balanceSats)} />
              {hasLiquidity && !data.privacyMode && (
                <SSDashboardBar
                  segments={[
                    {
                      color: Colors.mutedGreen,
                      key: 'local',
                      value: data.lightning.localBalanceSats
                    },
                    {
                      color: Colors.gray[600],
                      key: 'remote',
                      value: data.lightning.remoteBalanceSats
                    }
                  ]}
                />
              )}
            </View>
            <View style={styles.details}>
              <SSDashboardMeta tone="secondary" numberOfLines={1}>
                {data.lightning.alias ??
                  t('dashboard.signer.channelsCount', {
                    count: data.lightning.channelCount
                  })}
              </SSDashboardMeta>
              {data.lightning.onchainBalanceSats > 0 && (
                <SSDashboardAmountSentence
                  amount={sats(data.lightning.onchainBalanceSats)}
                  template={t('dashboard.signer.lightningOnchain', {
                    amount: AMOUNT_SLOT
                  })}
                />
              )}
              {!data.lightning.includedInTotal && (
                <SSDashboardMeta tone="faint">
                  {t('dashboard.signer.lightningNetworkExcluded', {
                    network: data.network
                  })}
                </SSDashboardMeta>
              )}
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'nostr') {
      const hasPending = data.nostr.nip46PendingCount > 0
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                icon={renderLayerIcon('nostr')}
                label={t('navigation.item.nostr')}
                trailing={<StatusDot live={data.nostr.relayConnected} />}
              />
              <SSText size="xl" weight="light" numberOfLines={1}>
                {data.nostr.activeAlias ??
                  t('dashboard.signer.identitiesCount', {
                    count: data.nostr.identityCount
                  })}
              </SSText>
            </View>
            {hasPending ? (
              <View style={styles.attentionPill}>
                <SSText
                  uppercase
                  size="xxs"
                  weight="medium"
                  style={styles.attentionText}
                >
                  {t('dashboard.signer.nip46Pending', {
                    count: data.nostr.nip46PendingCount
                  })}
                </SSText>
              </View>
            ) : (
              <SSDashboardMeta>
                {t('dashboard.signer.nip46Sessions', {
                  count: data.nostr.nip46SessionCount
                })}
              </SSDashboardMeta>
            )}
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'txLabels') {
      const totalLabeled = data.txLabels.reduce(
        (sum, row) => sum + row.labeled,
        0
      )
      const totalTxs = data.txLabels.reduce((sum, row) => sum + row.total, 0)
      return (
        <SSDashboardCard tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              label={t('dashboard.signer.txLabelsTitle')}
              trailing={
                totalTxs > 0
                  ? t('dashboard.signer.txLabelsCoverage', {
                      labeled: totalLabeled,
                      total: totalTxs
                    })
                  : undefined
              }
            />
            <View style={styles.ledger}>
              {data.txLabels.map((row) => (
                <SSPressable
                  key={row.protocol}
                  onPress={() => openRoute(SIGNER_LAYER_ROUTES[row.protocol])}
                  style={styles.labelRow}
                >
                  <View style={styles.labelRowTop}>
                    <View style={styles.ledgerLabelRow}>
                      {renderLayerIcon(row.protocol, CHIP_ICON_SIZE)}
                      <SSDashboardKicker>
                        {getLayerLabel(row.protocol)}
                      </SSDashboardKicker>
                    </View>
                    <SSDashboardMeta
                      tone={row.total > 0 ? 'secondary' : 'faint'}
                    >
                      {row.total > 0
                        ? t('dashboard.signer.txLabelsCounts', {
                            labeled: row.labeled,
                            unlabeled: row.unlabeled
                          })
                        : t('dashboard.signer.noTransactions')}
                    </SSDashboardMeta>
                  </View>
                  <SSDashboardBar
                    height={3}
                    segments={
                      row.total > 0
                        ? [
                            {
                              color: Colors.gray[100],
                              key: 'labeled',
                              value: row.labeled
                            },
                            {
                              color: Colors.gray[800],
                              key: 'unlabeled',
                              value: row.unlabeled
                            }
                          ]
                        : []
                    }
                  />
                </SSPressable>
              ))}
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'agentSessions') {
      const { summary } = data.agentSessions
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconChatBubble
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={t('dashboard.signer.agentSessionsTitle')}
              trailing={
                summary.pendingSignatures > 0 && (
                  <View style={styles.attentionPill}>
                    <SSText
                      uppercase
                      size="xxs"
                      weight="medium"
                      style={styles.attentionText}
                    >
                      {t('dashboard.signer.pendingSignatures', {
                        count: summary.pendingSignatures
                      })}
                    </SSText>
                  </View>
                )
              }
            />
            <SSText size="lg" weight="light" numberOfLines={1}>
              {summary.latestPeerName}
              <SSText size="lg" weight="light" style={styles.faintText}>
                {META_SEPARATOR}
                {summary.latestStatusLabel}
              </SSText>
            </SSText>
            <View style={styles.metaRow}>
              <SSDashboardMeta tone="faint">
                {t('dashboard.signer.activeSessionsMeta', {
                  active: summary.activeSessions,
                  working: summary.workingCount
                })}
              </SSDashboardMeta>
              {summary.lastReplyCostSats !== undefined && (
                <SSDashboardAmountSentence
                  amount={sats(summary.lastReplyCostSats)}
                  template={t('dashboard.signer.lastReplyCost', {
                    amount: AMOUNT_SLOT
                  })}
                />
              )}
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'calendar') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconCalendar
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={t('dashboard.signer.calendarTitle')}
              trailing={t('dashboard.signer.upcomingCount', {
                count: data.calendar.upcomingCount
              })}
            />
            <View style={styles.ledger}>
              {data.calendar.reminders.map((reminder) => (
                <View key={reminder.id} style={styles.calendarRow}>
                  <View style={styles.calendarWhen}>
                    <SSText size="md" type="mono" weight="light">
                      {reminder.timeLabel}
                    </SSText>
                    <SSDashboardKicker>{reminder.dateLabel}</SSDashboardKicker>
                  </View>
                  <View style={styles.calendarBody}>
                    <SSText size="sm" numberOfLines={1}>
                      {reminder.title}
                    </SSText>
                    {reminder.invited && (
                      <SSDashboardMeta tone="faint">
                        {t('dashboard.signer.calendarInvited')}
                      </SSDashboardMeta>
                    )}
                  </View>
                </View>
              ))}
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'branta') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                label={t('dashboard.signer.brantaTitle')}
              />
              <SSText size="xl" weight="light" style={styles.capitalize}>
                {data.branta.mode}
              </SSText>
            </View>
            <SSDashboardMeta>
              {data.branta.verifiedCount > 0
                ? t('dashboard.signer.brantaVerified', {
                    count: data.branta.verifiedCount
                  })
                : t('dashboard.signer.brantaReady')}
            </SSDashboardMeta>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'quickActions') {
      const receiveRoute = resolveSignerQuickActionRoute(data, 'receive')
      const chatRoute = resolveSignerNostrRoute(data, 'chat')
      const calendarRoute = resolveSignerNostrRoute(data, 'calendar')
      const actions: DashboardQuickActionItem[] = [
        {
          icon: (color, size) => (
            <SSIconScan width={size} height={size} stroke={color} />
          ),
          id: 'scan',
          label: t('dashboard.signer.actionScan'),
          onPress: () => onScan?.()
        },
        {
          icon: (color, size) => (
            <SSIconQR width={size} height={size} color={color} />
          ),
          id: 'receive',
          label: t('dashboard.signer.actionReceive'),
          onPress: () => openRoute(receiveRoute)
        },
        {
          icon: (color, size) => (
            <SSIconChatBubble width={size} height={size} color={color} />
          ),
          id: 'chat',
          label: t('dashboard.signer.actionChat'),
          onPress: () => openRoute(chatRoute)
        },
        {
          icon: (color, size) => (
            <SSIconCalendar width={size} height={size} color={color} />
          ),
          id: 'calendar',
          label: t('dashboard.signer.actionCalendar'),
          onPress: () => openRoute(calendarRoute)
        }
      ]
      return (
        <SSDashboardQuickActions
          title={t('dashboard.quickActions.title')}
          actions={actions}
        />
      )
    }

    return (
      <SSDashboardCard tone={widget.tone}>
        <View style={styles.stack}>
          <SSDashboardWidgetHeader
            label={t('dashboard.signer.exploreLayers')}
          />
          <View style={styles.pillWrap}>
            {data.uncreatedLayers.map((layer) => (
              <SSDashboardChip
                key={layer}
                accessibilityLabel={`${t('dashboard.signer.setupLayer')} ${getLayerLabel(layer)}`}
                onPress={() => openRoute(SIGNER_LAYER_ROUTES[layer])}
              >
                {renderLayerIcon(layer, CHIP_ICON_SIZE)}
                <SSText size="xs" uppercase style={styles.chipLabel}>
                  {getLayerLabel(layer)}
                </SSText>
                <SSText size="xs" style={styles.faintText}>
                  +
                </SSText>
              </SSDashboardChip>
            ))}
          </View>
        </View>
      </SSDashboardCard>
    )
  }

  return (
    <SSDashboardGrid
      bands={bands}
      layoutKey={layoutKey}
      renderWidget={renderWidget}
    />
  )
}

const styles = StyleSheet.create({
  allocationBlock: {
    gap: 10
  },
  amountBlock: {
    gap: 4
  },
  attentionPill: {
    alignSelf: 'flex-start',
    borderColor: DASHBOARD_ATTENTION_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  attentionText: {
    color: DASHBOARD_ATTENTION_COLOR,
    letterSpacing: 0.6
  },
  calendarBody: {
    flex: 1,
    gap: 2
  },
  calendarRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    paddingTop: 4
  },
  calendarWhen: {
    gap: 2,
    minWidth: 64
  },
  capitalize: {
    textTransform: 'capitalize'
  },
  chipLabel: {
    color: DASHBOARD_TEXT_PRIMARY,
    letterSpacing: 0.8
  },
  details: {
    gap: 4
  },
  faintText: {
    color: DASHBOARD_TEXT_FAINT
  },
  footnotes: {
    gap: 4
  },
  inlineRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6
  },
  labelRow: {
    gap: 6,
    paddingTop: 4
  },
  labelRowTop: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between'
  },
  ledger: {
    gap: 10
  },
  ledgerAmounts: {
    alignItems: 'flex-end',
    gap: 2
  },
  ledgerLabelRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6
  },
  ledgerRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    paddingTop: 4
  },
  legendSwatch: {
    borderRadius: 1,
    height: 6,
    width: 6
  },
  metaRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between'
  },
  mintDots: {
    flexDirection: 'row',
    gap: 4
  },
  networkBadge: {
    borderColor: DASHBOARD_HAIRLINE_STRONG,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1
  },
  onboarding: {
    gap: 18
  },
  onboardingCopy: {
    gap: 8
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  primaryAction: {
    height: PRIMARY_ACTION_HEIGHT,
    justifyContent: 'center'
  },
  primaryActionLabel: {
    color: Colors.black,
    letterSpacing: 1
  },
  setupCopy: {
    gap: 4
  },
  setupPitch: {
    minHeight: SETUP_PITCH_MIN_HEIGHT
  },
  setupPlus: {
    opacity: PLUS_ICON_OPACITY
  },
  setupTile: {
    flex: 1,
    gap: 22,
    justifyContent: 'space-between'
  },
  setupTop: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  spaceBetween: {
    flex: 1,
    gap: 18,
    justifyContent: 'space-between'
  },
  spaceBetweenTight: {
    flex: 1,
    gap: 12,
    justifyContent: 'space-between'
  },
  stack: {
    gap: 10
  },
  statusDot: {
    borderRadius: 4,
    height: 7,
    width: 7
  },
  statusIdle: {
    borderColor: Colors.gray[500],
    borderWidth: 1
  },
  statusLive: {
    backgroundColor: DASHBOARD_LIVE_DOT_COLOR
  },
  title: {
    color: DASHBOARD_TEXT_PRIMARY
  }
})

export default SSSignerDashboard
