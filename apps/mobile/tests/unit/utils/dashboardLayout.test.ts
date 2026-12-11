import type { LayoutableWidget } from '@/types/ui/dashboard'
import { planDashboardLayout } from '@/utils/dashboardLayout'

describe('planDashboardLayout', () => {
  it('returns an empty list for empty widgets', () => {
    expect(planDashboardLayout([])).toStrictEqual([])
  })

  it('pairs consecutive half widgets into equal 50/50 pair bands', () => {
    const widgets: LayoutableWidget[] = [
      { id: 'a', size: 'half' },
      { id: 'b', size: 'half' },
      { id: 'c', size: 'half' },
      { id: 'd', size: 'half' }
    ]

    const bands = planDashboardLayout(widgets)
    expect(bands).toStrictEqual([
      { kind: 'pair', left: widgets[0], right: widgets[1] },
      { kind: 'pair', left: widgets[2], right: widgets[3] }
    ])
  })

  it('promotes an odd trailing half widget to full width so rows have no holes', () => {
    const widgets: LayoutableWidget[] = [
      { id: 'a', size: 'half' },
      { id: 'b', size: 'half' },
      { id: 'c', size: 'half' }
    ]

    const bands = planDashboardLayout(widgets)
    expect(bands).toStrictEqual([
      { kind: 'pair', left: widgets[0], right: widgets[1] },
      { kind: 'full', widget: widgets[2] }
    ])
  })

  it('flushes buffered half items before emitting a full-width widget', () => {
    const widgets: LayoutableWidget[] = [
      { id: 'a', size: 'half' },
      { id: 'b', size: 'half' },
      { id: 'banner', size: 'full' },
      { id: 'solo', size: 'half' }
    ]

    const bands = planDashboardLayout(widgets)
    expect(bands.map((b) => b.kind)).toStrictEqual(['pair', 'full', 'full'])
  })

  it('promotes a lone half widget before a full widget to full width', () => {
    const widgets: LayoutableWidget[] = [
      { id: 'solo', size: 'half' },
      { id: 'banner', size: 'full' }
    ]

    const bands = planDashboardLayout(widgets)
    expect(bands).toStrictEqual([
      { kind: 'full', widget: widgets[0] },
      { kind: 'full', widget: widgets[1] }
    ])
  })
})
