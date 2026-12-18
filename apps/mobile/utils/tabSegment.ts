import { t } from '@/locales'
import { DEFAULT_TAB_SEGMENT, TAB_SEGMENTS } from '@/types/navigation/tabs'
import type { TabSegment } from '@/types/navigation/tabs'
import type { DashboardSection } from '@/types/ui/dashboard'

/**
 * Whether a route segment is one of the bottom tabs. Pass it to
 * `useSegments().find` to get the active tab.
 */
export function isTabSegment(segment: string): segment is TabSegment {
  return TAB_SEGMENTS.some((tabSegment) => tabSegment === segment)
}

/**
 * Whether the current router segments point to a tab's root index screen
 * rather than a pushed child screen inside that tab's stack.
 */
export function isTabRootRoute(segments: readonly string[]): boolean {
  const tabIndex = segments.findIndex(isTabSegment)
  if (tabIndex === -1) {
    return false
  }
  const rest = segments.slice(tabIndex + 1)
  return rest.length === 0 || (rest.length === 1 && rest[0] === 'index')
}

export function toTabSegment(segment: string | undefined): TabSegment {
  if (!segment || !isTabSegment(segment)) {
    return DEFAULT_TAB_SEGMENT
  }
  return segment
}

export function getTabSegmentLabel(segment: TabSegment): string {
  const labels: Record<TabSegment, string> = {
    '(converter)': t('navigation.label.converter'),
    '(explorer)': t('navigation.label.explorer'),
    '(signer)': t('navigation.label.signer')
  }
  return labels[segment]
}

export function tabSegmentToDashboardSection(
  segment: TabSegment
): DashboardSection {
  const map: Record<TabSegment, DashboardSection> = {
    '(converter)': 'converter',
    '(explorer)': 'explorer',
    '(signer)': 'signer'
  }
  return map[segment]
}
