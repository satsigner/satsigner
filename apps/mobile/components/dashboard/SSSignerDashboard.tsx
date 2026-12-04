import type { Href } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import SSDashboardCard from '@/components/dashboard/SSDashboardCard'
import SSDashboardGrid from '@/components/dashboard/SSDashboardGrid'
import {
  SSIconBitcoin,
  SSIconCalendar,
  SSIconChatBubble,
  SSIconECash,
  SSIconLightning,
  SSIconLock,
  SSIconNostr,
  SSIconTriangle
} from '@/components/icons'
import SSText from '@/components/SSText'
import {
  DASHBOARD_CHIP_FILL,
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE,
  DASHBOARD_HAIRLINE_STRONG,
  DASHBOARD_LIVE_DOT_COLOR,
  DASHBOARD_WARNING_ACCENT,
  DASHBOARD_WARNING_HAIRLINE
} from '@/constants/dashboard'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { SignerDashboardData, SignerLayerKey } from '@/types/ui/dashboard'
import {
  buildSignerDashboardWidgets,
  countActiveSignerLayers,
  countSignerActionableAlerts,
  formatFiatValue,
  formatSatsCompact,
  SIGNER_LAYER_ROUTES
} from '@/utils/dashboardData'
import type { SignerWidgetDescriptor } from '@/utils/dashboardData'
import { planDashboardLayout } from '@/utils/dashboardLayout'

const WIDGET_ICON_SIZE = 14
const CHIP_ICON_SIZE = 12

type SSSignerDashboardProps = {
  data: SignerDashboardData
  layoutKey?: string
  onNavigate?: (route: Href) => void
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

function SSSignerDashboard({
  data,
  layoutKey = 'signer-live',
  onNavigate
}: SSSignerDashboardProps) {
  const widgets = buildSignerDashboardWidgets(data)
  const bands = planDashboardLayout(widgets)
  const activeLayersCount = countActiveSignerLayers(data)
  const alertCount = countSignerActionableAlerts(data)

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
          <SSVStack gap="sm">
            <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
              {t('dashboard.signer.onboardingKicker')}
            </SSText>
            <SSText size="xl" weight="light">
              {t('dashboard.signer.onboardingTitle')}
            </SSText>
            <SSText size="sm" color="muted">
              {t('dashboard.signer.onboardingDescription')}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'unifiedBalance') {
      const layerBreakdown = [
        data.bitcoin.active
          ? {
              key: 'bitcoin',
              label: t('navigation.item.bitcoin'),
              sats: data.bitcoin.balanceSats
            }
          : null,
        data.ark.active
          ? {
              key: 'ark',
              label: t('navigation.item.ark'),
              sats: data.ark.spendableSats + data.ark.pendingSats
            }
          : null,
        data.ecash.active
          ? {
              key: 'ecash',
              label: t('navigation.item.ecash'),
              sats: data.ecash.balanceSats
            }
          : null,
        data.lightning.active
          ? {
              key: 'lightning',
              label: t('navigation.item.lightning'),
              sats: data.lightning.balanceSats
            }
          : null
      ].filter((item) => item !== null)

      return (
        <SSDashboardCard
          onPress={onPress}
          tone={widget.tone}
          style={styles.fillHeight}
        >
          <SSVStack gap="sm" style={styles.spaceBetween}>
            <SSVStack gap="xs">
              <SSHStack justifyBetween style={styles.headerRow}>
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('dashboard.signer.unifiedBalance')}
                </SSText>
                {data.network !== 'bitcoin' && (
                  <View style={styles.networkBadge}>
                    <SSText uppercase size="xxs" color="muted">
                      {data.network}
                    </SSText>
                  </View>
                )}
              </SSHStack>
              <SSText
                size={widget.size === 'hero' ? '2xl' : '3xl'}
                weight="light"
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatSatsCompact(data.totalBalanceSats, data.privacyMode)}
              </SSText>
              <SSText size="sm" color="muted">
                {formatFiatValue(
                  data.totalBalanceSats,
                  data.btcPrice,
                  data.fiatCurrency,
                  data.privacyMode
                )}
              </SSText>
            </SSVStack>

            <SSVStack gap="xs">
              {data.watchOnlyBalanceSats > 0 && (
                <SSText size="xs" color="muted">
                  {t('dashboard.signer.watchOnlyNote', {
                    amount: formatSatsCompact(
                      data.watchOnlyBalanceSats,
                      data.privacyMode
                    )
                  })}
                </SSText>
              )}
              {data.excludedPasswordProtectedCount > 0 && (
                <SSHStack gap="xs" style={styles.inlineRow}>
                  <SSIconLock width={11} height={11} />
                  <SSText size="xs" color="muted">
                    {t('dashboard.signer.passwordProtectedExcluded', {
                      count: data.excludedPasswordProtectedCount
                    })}
                  </SSText>
                </SSHStack>
              )}
              {layerBreakdown.length > 1 && (
                <View style={styles.pillWrap}>
                  {layerBreakdown.map((item) => (
                    <View key={item.key} style={styles.microPill}>
                      <SSText size="xxs" color="muted" uppercase>
                        {item.label}
                      </SSText>
                      <SSText size="xxs">
                        {formatSatsCompact(item.sats, data.privacyMode)}
                      </SSText>
                    </View>
                  ))}
                </View>
              )}
            </SSVStack>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'statLayers') {
      return (
        <SSDashboardCard tone={widget.tone} style={styles.fillHeight}>
          <SSVStack gap="xs" style={styles.spaceBetween}>
            <SSText size="2xl" weight="light">
              {activeLayersCount}
            </SSText>
            <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
              {t('dashboard.signer.activeLayers')}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'statAlerts') {
      return (
        <SSDashboardCard
          onPress={onPress}
          tone={widget.tone}
          style={styles.fillHeight}
        >
          <SSVStack gap="xs" style={styles.spaceBetween}>
            <SSText
              size="2xl"
              weight="light"
              style={alertCount > 0 ? styles.warningText : undefined}
            >
              {alertCount}
            </SSText>
            <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
              {alertCount > 0
                ? t('dashboard.signer.attentionNeeded')
                : t('dashboard.signer.allClear')}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'bitcoin') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="sm">
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSHStack gap="xs" style={styles.inlineRow}>
                {renderLayerIcon('bitcoin')}
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('navigation.item.bitcoin')}
                </SSText>
              </SSHStack>
              <SSText size="xxs" color="muted">
                {t('dashboard.signer.accountsCount', {
                  count: data.bitcoin.accountCount
                })}
              </SSText>
            </SSHStack>
            <SSText
              size="xl"
              weight="light"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatSatsCompact(data.bitcoin.balanceSats, data.privacyMode)}
            </SSText>
            {data.bitcoin.topAccountName && (
              <SSText size="xs" color="muted" numberOfLines={1}>
                {data.bitcoin.topAccountName}
              </SSText>
            )}
            <SSHStack gap="sm" style={styles.metaRow}>
              <SSText size="xxs" color="muted">
                {t('dashboard.signer.utxosCount', {
                  count: data.bitcoin.utxoCount
                })}
              </SSText>
              {data.bitcoin.mempoolPendingSats > 0 && (
                <SSText size="xxs" style={styles.warningText}>
                  {t('dashboard.signer.mempoolPending', {
                    amount: formatSatsCompact(
                      data.bitcoin.mempoolPendingSats,
                      data.privacyMode
                    )
                  })}
                </SSText>
              )}
              {data.bitcoin.syncingCount > 0 && (
                <SSText size="xxs" color="muted">
                  {t('dashboard.signer.syncing')}
                </SSText>
              )}
            </SSHStack>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'ark') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="sm">
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSHStack gap="xs" style={styles.inlineRow}>
                {renderLayerIcon('ark')}
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('navigation.item.ark')}
                </SSText>
              </SSHStack>
              <SSText size="xxs" color="muted">
                {t('dashboard.signer.vtxosCount', {
                  count: data.ark.vtxoCount
                })}
              </SSText>
            </SSHStack>
            <SSText
              size="xl"
              weight="light"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatSatsCompact(data.ark.spendableSats, data.privacyMode)}
            </SSText>
            {data.ark.pendingSats > 0 && (
              <SSText size="xs" color="muted">
                {t('dashboard.signer.pendingAmount', {
                  amount: formatSatsCompact(
                    data.ark.pendingSats,
                    data.privacyMode
                  )
                })}
              </SSText>
            )}
            {data.ark.needsRefreshSats > 0 && (
              <SSText size="xs" style={styles.warningText}>
                {t('dashboard.signer.arkNeedsRefresh', {
                  amount: formatSatsCompact(
                    data.ark.needsRefreshSats,
                    data.privacyMode
                  )
                })}
              </SSText>
            )}
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'ecash') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="sm">
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSHStack gap="xs" style={styles.inlineRow}>
                {renderLayerIcon('ecash')}
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('navigation.item.ecash')}
                </SSText>
              </SSHStack>
              <SSText size="xxs" color="muted">
                {t('dashboard.signer.mintsCount', {
                  count: data.ecash.mintCount
                })}
              </SSText>
            </SSHStack>
            <SSText
              size="xl"
              weight="light"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatSatsCompact(data.ecash.balanceSats, data.privacyMode)}
            </SSText>
            <SSText size="xs" color="muted">
              {t('dashboard.signer.mintsOnline', {
                connected: data.ecash.connectedMints,
                total: data.ecash.mintCount
              })}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'lightning') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="sm">
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSHStack gap="xs" style={styles.inlineRow}>
                {renderLayerIcon('lightning')}
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('navigation.item.lightning')}
                </SSText>
              </SSHStack>
              <View
                style={[
                  styles.statusDot,
                  data.lightning.isConnected
                    ? styles.statusDotLive
                    : styles.statusDotMuted
                ]}
              />
            </SSHStack>
            <SSText
              size="xl"
              weight="light"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatSatsCompact(data.lightning.balanceSats, data.privacyMode)}
            </SSText>
            <SSText size="xs" color="muted" numberOfLines={1}>
              {data.lightning.alias ??
                t('dashboard.signer.channelsCount', {
                  count: data.lightning.channelCount
                })}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'nostr') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="sm">
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSHStack gap="xs" style={styles.inlineRow}>
                {renderLayerIcon('nostr')}
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('navigation.item.nostr')}
                </SSText>
              </SSHStack>
              <View
                style={[
                  styles.statusDot,
                  data.nostr.relayConnected
                    ? styles.statusDotLive
                    : styles.statusDotMuted
                ]}
              />
            </SSHStack>
            <SSText size="lg" weight="light" numberOfLines={1}>
              {data.nostr.activeAlias ??
                t('dashboard.signer.identitiesCount', {
                  count: data.nostr.identityCount
                })}
            </SSText>
            <SSText
              size="xs"
              color={data.nostr.nip46PendingCount > 0 ? undefined : 'muted'}
              style={
                data.nostr.nip46PendingCount > 0
                  ? styles.warningText
                  : undefined
              }
            >
              {data.nostr.nip46PendingCount > 0
                ? t('dashboard.signer.nip46Pending', {
                    count: data.nostr.nip46PendingCount
                  })
                : t('dashboard.signer.nip46Sessions', {
                    count: data.nostr.nip46SessionCount
                  })}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'agentSessions') {
      const { summary } = data.agentSessions
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="sm">
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSHStack gap="xs" style={styles.inlineRow}>
                <SSIconChatBubble
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('dashboard.signer.agentSessionsTitle')}
                </SSText>
              </SSHStack>
              {summary.pendingSignatures > 0 && (
                <View style={styles.warningPill}>
                  <SSText size="xxs" style={styles.warningText} uppercase>
                    {t('dashboard.signer.pendingSignatures', {
                      count: summary.pendingSignatures
                    })}
                  </SSText>
                </View>
              )}
            </SSHStack>
            <SSText size="lg" weight="light" numberOfLines={1}>
              {summary.latestPeerName} · {summary.latestStatusLabel}
            </SSText>
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSText size="xs" color="muted">
                {t('dashboard.signer.activeSessionsMeta', {
                  active: summary.activeSessions,
                  working: summary.workingCount
                })}
              </SSText>
              {summary.lastReplyCostSats !== undefined && (
                <SSText size="xs" color="muted">
                  {t('dashboard.signer.lastReplyCost', {
                    sats: summary.lastReplyCostSats
                  })}
                </SSText>
              )}
            </SSHStack>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'calendar') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="sm">
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSHStack gap="xs" style={styles.inlineRow}>
                <SSIconCalendar
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('dashboard.signer.calendarTitle')}
                </SSText>
              </SSHStack>
              <SSText size="xxs" color="muted">
                {t('dashboard.signer.upcomingCount', {
                  count: data.calendar.upcomingCount
                })}
              </SSText>
            </SSHStack>
            <SSVStack gap="xs">
              {data.calendar.reminders.map((reminder) => (
                <SSHStack
                  key={reminder.id}
                  justifyBetween
                  style={styles.calendarRow}
                >
                  <View style={styles.calendarTimeBadge}>
                    <SSText size="xxs" color="muted" uppercase>
                      {reminder.dateLabel}
                    </SSText>
                    <SSText size="xs">{reminder.timeLabel}</SSText>
                  </View>
                  <SSVStack gap="none" style={styles.calendarBody}>
                    <SSText size="sm" numberOfLines={1}>
                      {reminder.title}
                    </SSText>
                    {reminder.invited && (
                      <SSText size="xxs" color="muted">
                        {t('dashboard.signer.calendarInvited')}
                      </SSText>
                    )}
                  </SSVStack>
                </SSHStack>
              ))}
            </SSVStack>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'branta') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="xs">
            <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
              {t('dashboard.signer.brantaTitle')}
            </SSText>
            <SSText size="md" weight="light" uppercase>
              {data.branta.mode}
            </SSText>
            <SSText size="xs" color="muted">
              {data.branta.verifiedCount > 0
                ? t('dashboard.signer.brantaVerified', {
                    count: data.branta.verifiedCount
                  })
                : t('dashboard.signer.brantaReady')}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    return (
      <SSDashboardCard tone={widget.tone}>
        <SSVStack gap="sm">
          <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
            {t('dashboard.signer.exploreLayers')}
          </SSText>
          <View style={styles.pillWrap}>
            {data.uncreatedLayers.map((layer) => (
              <Pressable
                key={layer}
                onPress={() => openRoute(SIGNER_LAYER_ROUTES[layer])}
                style={({ pressed }) => [
                  styles.layerChip,
                  pressed && styles.chipPressed
                ]}
              >
                {renderLayerIcon(layer, CHIP_ICON_SIZE)}
                <SSText size="xs" uppercase>
                  + {getLayerLabel(layer)}
                </SSText>
              </Pressable>
            ))}
          </View>
        </SSVStack>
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
  calendarBody: {
    flex: 1
  },
  calendarRow: {
    alignItems: 'center',
    backgroundColor: DASHBOARD_CHIP_FILL,
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  calendarTimeBadge: {
    minWidth: 66
  },
  chipPressed: {
    opacity: 0.7
  },
  fillHeight: {
    flex: 1
  },
  headerRow: {
    alignItems: 'center'
  },
  inlineRow: {
    alignItems: 'center'
  },
  kicker: {
    letterSpacing: 1
  },
  layerChip: {
    alignItems: 'center',
    backgroundColor: DASHBOARD_CHIP_FILL,
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  metaRow: {
    alignItems: 'center',
    flexWrap: 'wrap'
  },
  microPill: {
    backgroundColor: DASHBOARD_CHIP_FILL,
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  networkBadge: {
    borderColor: DASHBOARD_HAIRLINE_STRONG,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  spaceBetween: {
    flex: 1,
    justifyContent: 'space-between'
  },
  statusDot: {
    borderRadius: 4,
    height: 7,
    width: 7
  },
  statusDotLive: {
    backgroundColor: DASHBOARD_LIVE_DOT_COLOR
  },
  statusDotMuted: {
    backgroundColor: Colors.gray[600]
  },
  warningPill: {
    borderColor: DASHBOARD_WARNING_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  warningText: {
    color: DASHBOARD_WARNING_ACCENT
  }
})

export default SSSignerDashboard
