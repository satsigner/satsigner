import * as icons from '@/components/icons'
import { DESIGN_ICON_GROUPS } from '@/constants/designIconCatalog'

jest.mock<Partial<typeof import('react-native-reanimated')>>(
  'react-native-reanimated',
  () => ({
    createAnimatedComponent: jest.fn()
  })
)

describe('design icon gallery', () => {
  it('lists every exported icon once, including icons with preview adapters', () => {
    const entries = DESIGN_ICON_GROUPS.flatMap((group) => group.icons)
    const components = new Set(entries.map((entry) => entry.Component))
    const names = new Set(entries.map((entry) => entry.name))
    expect(names.size).toBe(entries.length)
    expect(components.size).toBe(entries.length)
    const { SSIconCircle, SSIconStatusDot, ...direct } = icons
    for (const icon of Object.values(direct)) {
      expect(components).toContain(icon)
    }
    for (const name of Object.keys({ SSIconCircle, SSIconStatusDot })) {
      expect(names).toContain(name.slice('SSIcon'.length))
    }
  })
})
