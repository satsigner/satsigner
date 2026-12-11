import type {
  DashboardLayoutBand,
  LayoutableWidget
} from '@/types/ui/dashboard'

function flushHalfBuffer<T extends LayoutableWidget>(
  buffer: T[],
  bands: DashboardLayoutBand<T>[]
) {
  let index = 0
  while (index + 1 < buffer.length) {
    bands.push({ kind: 'pair', left: buffer[index], right: buffer[index + 1] })
    index += 2
  }
  if (index < buffer.length) {
    bands.push({ kind: 'full', widget: buffer[index] })
  }
  buffer.length = 0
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
      flushHalfBuffer(buffer, bands)
      bands.push({ kind: 'full', widget })
      continue
    }
    buffer.push(widget)
  }

  flushHalfBuffer(buffer, bands)
  return bands
}
