import type { LayoutableWidget } from '@/types/ui/dashboard'
import { planDashboardLayout } from '@/utils/dashboardLayout'

describe('planDashboardLayout', () => {
  it('returns an empty list for empty widgets', () => {
    expect(planDashboardLayout([])).toStrictEqual([])
  })

  it('pairs a hero widget with two following companion widgets into an asymmetric band', () => {
    const widgets: LayoutableWidget[] = [
      { id: 'hero', size: 'hero' },
      { id: 'c1', size: 'companion' },
      { id: 'c2', size: 'companion' }
    ]

    const bands = planDashboardLayout(widgets)
    expect(bands).toHaveLength(1)
    expect(bands[0]).toStrictEqual({
      companions: [widgets[1], widgets[2]],
      hero: widgets[0],
      kind: 'asymmetric'
    })
  })

  it('promotes a lone hero widget without two companions to a full band', () => {
    const widgets: LayoutableWidget[] = [
      { id: 'hero', size: 'hero' },
      { id: 'half', size: 'half' }
    ]

    const bands = planDashboardLayout(widgets)
    expect(bands).toStrictEqual([
      { kind: 'full', widget: widgets[0] },
      { kind: 'full', widget: widgets[1] }
    ])
  })

  it('pairs two equal-sized non-full widgets into a pair band', () => {
    const widgets: LayoutableWidget[] = [
      { id: 'a', size: 'half' },
      { id: 'b', size: 'half' }
    ]

    const bands = planDashboardLayout(widgets)
    expect(bands).toStrictEqual([
      { kind: 'pair', left: widgets[0], right: widgets[1] }
    ])
  })

  it('balances mixed tall and compact widgets into two masonry columns by estimated height', () => {
    const widgets: LayoutableWidget[] = [
      { estimatedHeight: 200, id: 'tall', size: 'tall' },
      { estimatedHeight: 90, id: 'c1', size: 'compact' },
      { estimatedHeight: 90, id: 'c2', size: 'compact' },
      { estimatedHeight: 90, id: 'c3', size: 'compact' },
      { estimatedHeight: 90, id: 'c4', size: 'compact' }
    ]

    const bands = planDashboardLayout(widgets)
    expect(bands).toStrictEqual([
      {
        kind: 'masonry',
        left: [widgets[0], widgets[4]],
        right: [widgets[1], widgets[2], widgets[3]]
      }
    ])
  })

  it('flushes buffered masonry items before emitting a full-width widget', () => {
    const widgets: LayoutableWidget[] = [
      { id: 'a', size: 'half' },
      { id: 'b', size: 'half' },
      { id: 'banner', size: 'full' },
      { id: 'solo', size: 'compact' }
    ]

    const bands = planDashboardLayout(widgets)
    expect(bands.map((b) => b.kind)).toStrictEqual(['pair', 'full', 'full'])
  })
})
