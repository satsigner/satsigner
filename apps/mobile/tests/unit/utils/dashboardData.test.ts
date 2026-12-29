import { required } from '@/tests/utils/required'
import type { ArkMovement } from '@/types/models/Ark'
import type { LNDChannel } from '@/types/models/Lightning'
import { buildPriceChartData } from '@/utils/converterPriceChart'
import {
  AMOUNT_SLOT,
  buildConverterDashboardWidgets,
  buildExplorerDashboardWidgets,
  buildSignerDashboardWidgets,
  buildSignerOnboardingWidgets,
  computeDifficultySnapshot,
  computeHalvingSnapshot,
  countSignerActionableAlerts,
  countSignerBalanceAccounts,
  didLastFetchFail,
  formatBtcPrice,
  formatMaskedBtcPrice,
  formatPriceChange,
  formatFiatValue,
  formatSatsCompact,
  PRIVACY_MASK,
  resolveExplorerNetwork,
  resolveSignerNostrRoute,
  resolveSignerQuickActionRoute,
  splitAroundAmountSlot,
  splitBtcPrice,
  splitFiatAmount,
  splitSatsAmount,
  splitSatsPerFiat
} from '@/utils/dashboardData'
import {
  CONVERTER_DESIGN_SCENARIOS,
  EXPLORER_DESIGN_SCENARIOS,
  getNextScenarioIndex,
  SIGNER_DESIGN_SCENARIOS
} from '@/utils/dashboardFixtures'
import { planDashboardLayout } from '@/utils/dashboardLayout'
import { nostrAccountHref } from '@/utils/nostrNavigation'
import {
  computeLightningDashboardBalance,
  countArkTransactionLabels,
  doesLndMatchNetwork
} from '@/utils/signerDashboardTotals'

describe('dashboardData', () => {
  it('masks sats and fiat values when privacyMode is active', () => {
    expect(formatSatsCompact(250_000, true)).toBe(PRIVACY_MASK)
    expect(formatFiatValue(250_000, 95_000, 'USD', true)).toBe(PRIVACY_MASK)
  })

  it('formats sats and BTC cleanly and respects currencyUnit and useZeroPadding', () => {
    expect(formatSatsCompact(21)).toBe('21 sats')
    expect(formatSatsCompact(42_500)).toBe('42,500 sats')
    expect(formatSatsCompact(150_000_000)).toBe('150,000,000 sats')
    expect(formatSatsCompact(42_500, false, 'btc')).toBe('0.00 042 500 BTC')
    expect(formatSatsCompact(1000, false, 'btc')).toBe('0.00 001 000 BTC')
    expect(formatSatsCompact(150_000_000, false, 'btc')).toBe(
      '1.50 000 000 BTC'
    )
    expect(formatSatsCompact(0, false, 'btc')).toBe('0.00 000 000 BTC')
    expect(formatSatsCompact(21_000, false, 'sats', true)).toBe(
      '0.00 021 000 sats'
    )
  })

  it('formats sats per fiat with decimals for high-nominal currencies', () => {
    expect(splitSatsPerFiat(0, 'sats')).toStrictEqual({
      unit: '',
      value: '—'
    })
    expect(splitSatsPerFiat(1062.4, 'sats')).toStrictEqual({
      unit: 'sats',
      value: '1,062'
    })
    expect(splitSatsPerFiat(6.98, 'sats')).toStrictEqual({
      unit: 'sats',
      value: '6.98'
    })
    expect(splitSatsPerFiat(0.42, 'sats')).toStrictEqual({
      unit: 'sats',
      value: '0.42'
    })
  })

  it('splits amounts into a value and a unit so the unit can be muted', () => {
    expect(splitSatsAmount(42_500)).toStrictEqual({
      unit: 'sats',
      value: '42,500'
    })
    expect(splitSatsAmount(150_000_000)).toStrictEqual({
      unit: 'sats',
      value: '150,000,000'
    })
    expect(splitSatsAmount(150_000_000, false, 'btc')).toStrictEqual({
      unit: 'BTC',
      value: '1.50 000 000'
    })
    expect(splitSatsAmount(21_000, false, 'sats', true)).toStrictEqual({
      unit: 'sats',
      value: '0.00 021 000'
    })
    expect(splitFiatAmount(100_000, 95_000, 'USD')).toStrictEqual({
      unit: 'USD',
      value: '95.00'
    })
    expect(splitBtcPrice(95_000.4, 'EUR')).toStrictEqual({
      unit: 'EUR',
      value: '95,000'
    })
  })

  it('hides the unit while masked and when there is no price', () => {
    expect(splitSatsAmount(150_000_000, true)).toStrictEqual({
      unit: '',
      value: PRIVACY_MASK
    })
    expect(splitFiatAmount(100_000, 0, 'USD')).toStrictEqual({
      unit: '',
      value: '—'
    })
    expect(formatBtcPrice(0, 'USD')).toBe('—')
  })

  it('splits a translated sentence around the amount slot', () => {
    expect(splitAroundAmountSlot(`${AMOUNT_SLOT} pending`)).toStrictEqual({
      after: ' pending',
      before: ''
    })
    expect(splitAroundAmountSlot('Includes nothing')).toStrictEqual({
      after: '',
      before: 'Includes nothing'
    })
  })

  it('computes halving and difficulty progress from block height', () => {
    const halving = computeHalvingSnapshot(894_312)
    expect(halving.remainingBlocks).toBe(155_688)
    expect(halving.progressPercent).toBeGreaterThan(0)
    expect(halving.estimatedDays).toBeGreaterThan(0)

    const difficulty = computeDifficultySnapshot(894_312)
    expect(difficulty.remainingBlocks).toBeGreaterThan(0)
    expect(difficulty.remainingBlocks).toBeLessThanOrEqual(2016)
  })

  it('renders onboarding layout in regular full/pair bands for empty signer scenario', () => {
    const [emptyScenario] = SIGNER_DESIGN_SCENARIOS
    const widgets = buildSignerDashboardWidgets(emptyScenario.data)
    expect(widgets.map((w) => w.id)).toStrictEqual([
      'signer-onboarding',
      'signer-setup-ark',
      'signer-setup-ecash',
      'signer-setup-lightning',
      'signer-setup-nostr'
    ])
    expect(planDashboardLayout(widgets).map((band) => band.kind)).toStrictEqual(
      ['full', 'pair', 'pair']
    )
  })

  it('promotes the odd setup tile to full width in planDashboardLayout', () => {
    const widgets = buildSignerOnboardingWidgets(['ark', 'ecash', 'nostr'])
    expect(planDashboardLayout(widgets).map((b) => b.kind)).toStrictEqual([
      'full',
      'pair',
      'full'
    ])
  })

  it('hides unified balance when there is only 1 account and expands Bitcoin to full', () => {
    const [, minimalBtc] = SIGNER_DESIGN_SCENARIOS
    expect(countSignerBalanceAccounts(minimalBtc.data)).toBe(1)
    const widgets = buildSignerDashboardWidgets(minimalBtc.data)
    expect(widgets.find((w) => w.kind === 'unifiedBalance')).toBeUndefined()
    const bands = planDashboardLayout(widgets)
    expect(bands[0]).toStrictEqual({
      kind: 'full',
      widget: expect.objectContaining({ kind: 'bitcoin' })
    })
  })

  it('shows unified balance, txLabels, calendar, agent sessions, and branta for power user', () => {
    const powerUser = required(SIGNER_DESIGN_SCENARIOS.at(-1))
    const widgets = buildSignerDashboardWidgets(powerUser.data)
    const kinds = widgets.map((w) => w.kind)

    expect(kinds).toStrictEqual(
      expect.arrayContaining([
        'unifiedBalance',
        'txLabels',
        'agentSessions',
        'calendar',
        'branta',
        'ark',
        'ecash',
        'lightning',
        'nostr'
      ])
    )
    expect(powerUser.data.watchOnlyBalanceSats).toBeGreaterThan(0)
    expect(powerUser.data.excludedPasswordProtectedCount).toBeGreaterThan(0)

    const bands = planDashboardLayout(widgets)
    expect(bands[0].kind).toBe('full')
    expect(bands[1].kind).toBe('pair')
  })

  it('matches LND chains against selected Bitcoin network', () => {
    expect(
      doesLndMatchNetwork([{ chain: 'bitcoin', network: 'mainnet' }], 'bitcoin')
    ).toBe(true)
    expect(
      doesLndMatchNetwork([{ chain: 'bitcoin', network: 'mainnet' }], 'signet')
    ).toBe(false)
    expect(
      doesLndMatchNetwork([{ chain: 'bitcoin', network: 'signet' }], 'signet')
    ).toBe(true)
    expect(doesLndMatchNetwork(undefined, 'bitcoin')).toBe(true)
    expect(doesLndMatchNetwork(undefined, 'signet')).toBe(false)
  })

  it('builds minimal offline fallback for disconnected explorer scenario', () => {
    const [offline] = EXPLORER_DESIGN_SCENARIOS
    const widgets = buildExplorerDashboardWidgets(offline.data)
    expect(widgets.map((w) => w.kind)).toStrictEqual([
      'nodeStatus',
      'networkToggle',
      'quickLookup'
    ])
  })

  it('prefers Mainnet for the explorer and falls back to Signet', () => {
    expect(resolveExplorerNetwork('bitcoin', true)).toStrictEqual({
      isFallback: false,
      network: 'bitcoin'
    })
    expect(resolveExplorerNetwork('bitcoin', false)).toStrictEqual({
      isFallback: true,
      network: 'signet'
    })
    expect(resolveExplorerNetwork('signet', true)).toStrictEqual({
      isFallback: false,
      network: 'signet'
    })
  })

  it('reads a probe as failing until a fetch succeeds again', () => {
    expect(didLastFetchFail({ dataUpdatedAt: 0, errorUpdatedAt: 0 })).toBe(
      false
    )
    expect(didLastFetchFail({ dataUpdatedAt: 0, errorUpdatedAt: 1000 })).toBe(
      true
    )
    expect(
      didLastFetchFail({ dataUpdatedAt: 2000, errorUpdatedAt: 1000 })
    ).toBe(false)
    expect(
      didLastFetchFail({ dataUpdatedAt: 2000, errorUpdatedAt: 3000 })
    ).toBe(true)
  })

  it('builds regular full chaintip + fee pair top bands for connected explorer scenario', () => {
    const [, calm] = EXPLORER_DESIGN_SCENARIOS
    const widgets = buildExplorerDashboardWidgets(calm.data)
    const bands = planDashboardLayout(widgets)
    expect(bands[0].kind).toBe('full')
    expect(bands[1].kind).toBe('pair')
  })

  it('always includes priceChart on converter and adapts between offline and live states', () => {
    const offlineWidgets = buildConverterDashboardWidgets(
      CONVERTER_DESIGN_SCENARIOS[0].data
    )
    expect(offlineWidgets.map((w) => w.kind)).toStrictEqual([
      'btcPrice',
      'priceChart',
      'energy',
      'blockTime',
      'quickActions'
    ])

    const liveWidgets = buildConverterDashboardWidgets(
      CONVERTER_DESIGN_SCENARIOS[1].data
    )
    expect(liveWidgets.map((w) => w.kind)).toContain('priceChart')
    const bands = planDashboardLayout(liveWidgets)
    expect(bands[0].kind).toBe('full')
    expect(bands[1].kind).toBe('pair')
  })

  it('opens the chart page without a current price when there is a history', () => {
    const [offline, live] = CONVERTER_DESIGN_SCENARIOS
    const chartRoute = (data: typeof offline.data) =>
      buildConverterDashboardWidgets(data).find(
        (widget) => widget.kind === 'priceChart'
      )?.route

    expect(chartRoute(offline.data)).toBe('/settings/fiat')
    expect(
      chartRoute({ ...offline.data, priceChart: live.data.priceChart })
    ).toBe('/converter/priceChart')
  })

  it('cycles scenario indices cleanly', () => {
    expect(getNextScenarioIndex(0, 4)).toBe(1)
    expect(getNextScenarioIndex(3, 4)).toBe(0)
    expect(getNextScenarioIndex(0, 1)).toBe(0)
  })

  it('routes nostr quick actions to the active identity or the nostr layer', () => {
    const [, singleBtc] = SIGNER_DESIGN_SCENARIOS
    const withoutIdentity = {
      ...singleBtc.data,
      nostr: { ...singleBtc.data.nostr, activeNpub: undefined }
    }
    expect(resolveSignerNostrRoute(withoutIdentity, 'chat')).toBe(
      '/signer/nostr'
    )

    const npub = 'npub1test'
    const withIdentity = {
      ...singleBtc.data,
      nostr: { ...singleBtc.data.nostr, activeNpub: npub }
    }
    expect(resolveSignerNostrRoute(withIdentity, 'chat')).toStrictEqual(
      nostrAccountHref(npub, 'chat')
    )
    expect(resolveSignerNostrRoute(withIdentity, 'calendar')).toStrictEqual(
      nostrAccountHref(npub, 'calendar')
    )
  })

  it('routes a single bitcoin account without a direct target through the account list', () => {
    const [, singleBtc] = SIGNER_DESIGN_SCENARIOS
    const lockedOrImported = {
      ...singleBtc.data,
      bitcoin: {
        ...singleBtc.data.bitcoin,
        accountCount: 1,
        singleAccountId: undefined
      }
    }
    expect(
      resolveSignerQuickActionRoute(lockedOrImported, 'receive')
    ).toStrictEqual({
      params: { action: 'receive' },
      pathname: '/signer/bitcoin/accountList'
    })
  })

  it('preserves send and receive actions through quick action routing', () => {
    const [, singleBtc, multiBtc] = SIGNER_DESIGN_SCENARIOS
    const singleBtcWithId = {
      ...singleBtc.data,
      bitcoin: { ...singleBtc.data.bitcoin, singleAccountId: 'btc-1' }
    }
    expect(
      resolveSignerQuickActionRoute(singleBtcWithId, 'send')
    ).toStrictEqual({
      params: { id: 'btc-1' },
      pathname: '/signer/bitcoin/account/[id]/signAndSend/selectUtxoList'
    })
    expect(
      resolveSignerQuickActionRoute(singleBtcWithId, 'receive')
    ).toStrictEqual({
      params: { id: 'btc-1' },
      pathname: '/signer/bitcoin/account/[id]/receive'
    })

    expect(resolveSignerQuickActionRoute(multiBtc.data, 'send')).toStrictEqual({
      params: { action: 'send' },
      pathname: '/signer/bitcoin/accountList'
    })
    expect(
      resolveSignerQuickActionRoute(multiBtc.data, 'receive')
    ).toStrictEqual({
      params: { action: 'receive' },
      pathname: '/signer/bitcoin/accountList'
    })

    const arkOnly = {
      ...singleBtc.data,
      ark: {
        ...singleBtc.data.ark,
        accountCount: 1,
        active: true,
        singleAccountId: 'ark-1'
      },
      bitcoin: { ...singleBtc.data.bitcoin, accountCount: 0, active: false }
    }
    expect(resolveSignerQuickActionRoute(arkOnly, 'send')).toStrictEqual({
      params: { id: 'ark-1' },
      pathname: '/signer/ark/account/[id]/send'
    })
    expect(resolveSignerQuickActionRoute(arkOnly, 'receive')).toStrictEqual({
      params: { id: 'ark-1' },
      pathname: '/signer/ark/account/[id]/receive'
    })

    const lightningOnly = {
      ...arkOnly,
      ark: { ...arkOnly.ark, accountCount: 0, active: false },
      lightning: { ...arkOnly.lightning, active: true }
    }
    expect(resolveSignerQuickActionRoute(lightningOnly, 'send')).toBe(
      '/signer/lightning/pay'
    )
    expect(resolveSignerQuickActionRoute(lightningOnly, 'receive')).toBe(
      '/signer/lightning/invoice'
    )
  })

  it('excludes refresh labels from Ark transaction label coverage', () => {
    const baseMovement: ArkMovement = {
      completedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      effectiveBalanceSats: 1000,
      id: 1,
      inputVtxoIds: [],
      intendedBalanceSats: 1000,
      metadata: {},
      offchainFeeSats: 0,
      outputVtxoIds: [],
      receivedOnAddresses: [],
      sentToAddresses: [],
      status: 'successful',
      subsystemKind: 'arkoor',
      subsystemName: 'bark.send',
      updatedAt: '2026-01-01T00:00:00.000Z'
    }
    const movements: ArkMovement[] = [
      { ...baseMovement, id: 1 },
      { ...baseMovement, id: 2 },
      { ...baseMovement, id: 3, subsystemName: 'bark.refresh' }
    ]
    const labels = {
      'movement:1': { label: 'Coffee', ref: 'movement:1', type: 'tx' as const },
      'movement:2': { label: '   ', ref: 'movement:2', type: 'tx' as const },
      'movement:3': {
        label: 'Refresh note',
        ref: 'movement:3',
        type: 'tx' as const
      }
    }
    expect(countArkTransactionLabels(movements, labels)).toStrictEqual({
      labeled: 1,
      total: 2
    })
  })

  it('uses refreshed channels for Lightning balance while keeping on-chain total', () => {
    const refreshedChannels = [
      { local_balance: '12000', remote_balance: '8000' } as LNDChannel
    ]
    const cachedBalance = {
      channel_balance: 50_000,
      onchain_balance: 30_000,
      pending_open_balance: 0,
      unsettled_local_balance: 0
    }
    expect(
      computeLightningDashboardBalance(refreshedChannels, cachedBalance)
    ).toStrictEqual({
      balanceSats: 42_000,
      channelSats: 12_000,
      localSats: 12_000,
      onchainSats: 30_000,
      remoteSats: 8000
    })

    expect(
      computeLightningDashboardBalance(undefined, cachedBalance)
    ).toStrictEqual({
      balanceSats: 80_000,
      channelSats: 50_000,
      localSats: 0,
      onchainSats: 30_000,
      remoteSats: 0
    })
  })

  it('shows the first bitcoin prices and what changed since', () => {
    expect(formatMaskedBtcPrice(0.0505, 'USD', false)).toBe('0.05')
    expect(formatMaskedBtcPrice(125_073.4, 'USD', false)).toBe('125,073')
    expect(formatMaskedBtcPrice(null, 'USD', false)).toBe('—')
    expect(formatPriceChange(54_010_948.44, false)).toBe('+54,010,948.4%')
    expect(formatPriceChange(-3.25, false)).toBe('-3.3%')
    expect(formatPriceChange(null, false)).toBeNull()
  })

  it('hides prices and changes in privacy mode', () => {
    expect(formatMaskedBtcPrice(125_073, 'USD', true)).toBe(PRIVACY_MASK)
    expect(formatPriceChange(12, true)).toBe(PRIVACY_MASK)
  })

  it('uses priceFetchedAtSec for converter chart point and 12-hour append check', () => {
    const day1 = 1_700_000_000
    const day2 = day1 + 86_400
    const localSeries = [
      { price: 90_000, time: day1 },
      { price: 92_000, time: day2 }
    ]

    const freshFetchTime = day2 + 50_000
    const withFresh = buildPriceChartData({
      btcPrice: 95_000,
      fetchCurrentPrices: true,
      fetchHistoricalPrices: true,
      localSeries,
      priceFetchedAtSec: freshFetchTime,
      priceSource: 'remote',
      remoteProviderLabel: 'Mempool'
    })
    expect(withFresh.points.at(-1)).toStrictEqual({
      price: 95_000,
      time: freshFetchTime
    })

    const staleFetchTime = day2 + 1000
    const withStale = buildPriceChartData({
      btcPrice: 95_000,
      fetchCurrentPrices: true,
      fetchHistoricalPrices: true,
      localSeries,
      priceFetchedAtSec: staleFetchTime,
      priceSource: 'remote',
      remoteProviderLabel: 'Mempool'
    })
    expect(withStale.points).toHaveLength(2)
    expect(withStale.points.at(-1)).toStrictEqual({
      price: 92_000,
      time: day2
    })

    const withoutTimestamp = buildPriceChartData({
      btcPrice: 95_000,
      fetchCurrentPrices: true,
      fetchHistoricalPrices: true,
      localSeries,
      priceFetchedAtSec: null,
      priceSource: 'remote',
      remoteProviderLabel: 'Mempool'
    })
    expect(withoutTimestamp.points).toHaveLength(2)
  })

  it('counts exposed Bitcoin addresses as an actionable signer alert', () => {
    const base = SIGNER_DESIGN_SCENARIOS[0].data
    const baseline = countSignerActionableAlerts(base)
    const withExposure = countSignerActionableAlerts({
      ...base,
      bitcoin: {
        ...base.bitcoin,
        exposedAddressCount: 2,
        exposedSats: 120_000
      }
    })
    expect(withExposure).toBe(baseline + 1)
  })
})
