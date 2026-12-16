import type {
  DashboardLayoutBand,
  LayoutableWidget
} from '@/types/ui/dashboard'

const WIDGETS_PER_PAIR = 2

function packHalfWidgets<T extends LayoutableWidget>(
  halves: T[]
): DashboardLayoutBand<T>[] {
  const pairs = Array.from(
    { length: Math.floor(halves.length / WIDGETS_PER_PAIR) },
    (_, pairIndex): DashboardLayoutBand<T> => ({
      kind: 'pair',
      left: halves[pairIndex * WIDGETS_PER_PAIR],
      right: halves[pairIndex * WIDGETS_PER_PAIR + 1]
    })
  )
  const lastHalf = halves.at(-1)
  if (!lastHalf || halves.length % WIDGETS_PER_PAIR === 0) {
    return pairs
  }
  return [...pairs, { kind: 'full', widget: lastHalf }]
}

/**
 * Packs widgets into a regular 1-column (`full`) or 2-column 50/50 (`pair`) grid.
 * An odd trailing half widget promotes to full width so rows stay flush with
 * consistent gaps and equal-height cells.
 */
export function planDashboardLayout<T extends LayoutableWidget>(
  widgets: T[]
): DashboardLayoutBand<T>[] {
  if (widgets.length === 0) {
    return []
  }

  const bands: DashboardLayoutBand<T>[] = []
  const buffer: T[] = []

  for (const widget of widgets) {
    if (widget.size === 'full') {
      bands.push(...packHalfWidgets(buffer), { kind: 'full', widget })
      buffer.length = 0
      continue
    }
    buffer.push(widget)
  }

  bands.push(...packHalfWidgets(buffer))
  return bands
}
