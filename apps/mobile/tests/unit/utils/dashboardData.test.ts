import { doesLndMatchNetwork } from '@/hooks/useSignerDashboardData'
import {
  AMOUNT_SLOT,
  buildConverterDashboardWidgets,
  buildExplorerDashboardWidgets,
  buildSignerDashboardWidgets,
  buildSignerOnboardingWidgets,
  computeDifficultySnapshot,
  computeHalvingSnapshot,
  countSignerBalanceAccounts,
  didLastFetchFail,
  formatBtcPrice,
  formatFiatValue,
  formatSatsCompact,
  PRIVACY_MASK,
  resolveExplorerNetwork,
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

describe('dashboardData', () => {
  it('masks sats and fiat values when privacyMode is active', () => {
    expect(formatSatsCompact(250_000, true)).toBe(PRIVACY_MASK)
    expect(formatFiatValue(250_000, 95_000, 'USD', true)).toBe(PRIVACY_MASK)
  })

  it('formats sats and BTC cleanly and respects currencyUnit', () => {
    expect(formatSatsCompact(42_500)).toBe('42,500 sats')
    expect(formatSatsCompact(150_000_000)).toBe('1.5000 BTC')
    expect(formatSatsCompact(42_500, false, 'btc')).toBe('0.0004 BTC')
    expect(formatSatsCompact(1000, false, 'btc')).toBe('0.00001000 BTC')
    expect(formatSatsCompact(0, false, 'btc')).toBe('0.0000 BTC')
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
      unit: 'BTC',
      value: '1.5000'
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
    const powerUser = SIGNER_DESIGN_SCENARIOS.at(-1)
    expect(powerUser).toBeDefined()
    const widgets = buildSignerDashboardWidgets(powerUser!.data)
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
    expect(powerUser!.data.watchOnlyBalanceSats).toBeGreaterThan(0)
    expect(powerUser!.data.excludedPasswordProtectedCount).toBeGreaterThan(0)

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

  it('cycles scenario indices cleanly', () => {
    expect(getNextScenarioIndex(0, 4)).toBe(1)
    expect(getNextScenarioIndex(3, 4)).toBe(0)
    expect(getNextScenarioIndex(0, 1)).toBe(0)
  })
})
