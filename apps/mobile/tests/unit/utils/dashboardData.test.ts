import {
  buildConverterDashboardWidgets,
  buildExplorerDashboardWidgets,
  buildSignerDashboardWidgets,
  buildSignerOnboardingWidgets,
  computeDifficultySnapshot,
  computeHalvingSnapshot,
  AMOUNT_SLOT,
  didLastFetchFail,
  formatBtcPrice,
  formatFiatValue,
  formatSatsCompact,
  PRIVACY_MASK,
  resolveExplorerNetwork,
  splitAroundAmountSlot,
  splitBtcPrice,
  splitFiatAmount,
  splitSatsAmount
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

  it('formats sats and BTC cleanly', () => {
    expect(formatSatsCompact(42_500)).toBe('42,500 sats')
    expect(formatSatsCompact(150_000_000)).toBe('1.5000 BTC')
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

  it('renders onboarding layout for empty signer scenario', () => {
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
      ['full', 'masonry']
    )
  })

  it('spans the odd setup tile across the full width', () => {
    const widgets = buildSignerOnboardingWidgets(['ark', 'ecash', 'nostr'])
    expect(widgets.map((w) => w.size)).toStrictEqual([
      'full',
      'half',
      'half',
      'full'
    ])
  })

  it('expands Bitcoin to full width when it is the only active signer layer', () => {
    const [, minimalBtc] = SIGNER_DESIGN_SCENARIOS
    const widgets = buildSignerDashboardWidgets(minimalBtc.data)
    const balanceWidget = widgets.find((w) => w.kind === 'unifiedBalance')
    const btcWidget = widgets.find((w) => w.kind === 'bitcoin')
    expect(balanceWidget?.size).toBe('full')
    expect(btcWidget?.size).toBe('full')
  })

  it('builds asymmetric hero + calendar + agent sessions + branta for power user signer scenario', () => {
    const powerUser = SIGNER_DESIGN_SCENARIOS.at(-1)
    expect(powerUser).toBeDefined()
    const widgets = buildSignerDashboardWidgets(powerUser!.data)
    const kinds = widgets.map((w) => w.kind)

    expect(kinds).toStrictEqual(
      expect.arrayContaining([
        'unifiedBalance',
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
    expect(bands[0].kind).toBe('asymmetric')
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

  it('builds asymmetric chaintip + fee companion top band for connected explorer scenario', () => {
    const [, calm] = EXPLORER_DESIGN_SCENARIOS
    const widgets = buildExplorerDashboardWidgets(calm.data)
    const bands = planDashboardLayout(widgets)
    expect(bands[0].kind).toBe('asymmetric')
  })

  it('adapts converter dashboard between offline and live price states', () => {
    const offlineWidgets = buildConverterDashboardWidgets(
      CONVERTER_DESIGN_SCENARIOS[0].data
    )
    expect(offlineWidgets.map((w) => w.kind)).toStrictEqual([
      'btcPrice',
      'energy',
      'blockTime'
    ])

    const liveWidgets = buildConverterDashboardWidgets(
      CONVERTER_DESIGN_SCENARIOS[1].data
    )
    const bands = planDashboardLayout(liveWidgets)
    expect(bands[0].kind).toBe('asymmetric')
  })

  it('cycles scenario indices cleanly', () => {
    expect(getNextScenarioIndex(0, 4)).toBe(1)
    expect(getNextScenarioIndex(3, 4)).toBe(0)
    expect(getNextScenarioIndex(0, 1)).toBe(0)
  })
})
