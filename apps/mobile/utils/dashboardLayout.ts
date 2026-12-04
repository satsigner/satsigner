import type {
  DashboardLayoutBand,
  DashboardWidgetSize,
  LayoutableWidget
} from '@/types/ui/dashboard'

const DEFAULT_ESTIMATED_HEIGHT: Record<DashboardWidgetSize, number> = {
  compact: 92,
  companion: 92,
  full: 120,
  half: 120,
  hero: 196,
  tall: 184
}

function getWidgetHeight(widget: LayoutableWidget): number {
  return widget.estimatedHeight ?? DEFAULT_ESTIMATED_HEIGHT[widget.size]
}

function packMasonryBuffer<T extends LayoutableWidget>(
  buffer: T[]
): DashboardLayoutBand<T> | null {
  if (buffer.length === 0) {
    return null
  }
  if (buffer.length === 1) {
    return { kind: 'full', widget: buffer[0] }
  }
  if (buffer.length === 2 && buffer[0].size === buffer[1].size) {
    return { kind: 'pair', left: buffer[0], right: buffer[1] }
  }

  const left: T[] = []
  const right: T[] = []
  const heights = { left: 0, right: 0 }

  for (const widget of buffer) {
    const height = getWidgetHeight(widget)
    if (heights.left <= heights.right) {
      left.push(widget)
      heights.left += height
    } else {
      right.push(widget)
      heights.right += height
    }
  }

  return { kind: 'masonry', left, right }
}

export function planDashboardLayout<T extends LayoutableWidget>(
  widgets: T[]
): DashboardLayoutBand<T>[] {
  if (widgets.length === 0) {
    return []
  }

  const bands: DashboardLayoutBand<T>[] = []
  const buffer: T[] = []
  const cursor = { skipCount: 0 }

  for (const [index, widget] of widgets.entries()) {
    if (cursor.skipCount > 0) {
      cursor.skipCount -= 1
      continue
    }

    if (widget.size === 'full') {
      const flushed = packMasonryBuffer(buffer)
      if (flushed) {
        bands.push(flushed)
      }
      buffer.length = 0
      bands.push({ kind: 'full', widget })
      continue
    }

    if (widget.size === 'hero') {
      const firstCompanion = widgets[index + 1]
      const secondCompanion = widgets[index + 2]
      const hasCompanionPair =
        firstCompanion?.size === 'companion' &&
        secondCompanion?.size === 'companion'

      const flushed = packMasonryBuffer(buffer)
      if (flushed) {
        bands.push(flushed)
      }
      buffer.length = 0

      if (hasCompanionPair) {
        const companions: [T, T] = [firstCompanion, secondCompanion]
        bands.push({ companions, hero: widget, kind: 'asymmetric' })
        cursor.skipCount = 2
      } else {
        bands.push({ kind: 'full', widget })
      }
      continue
    }

    buffer.push(widget)
  }

  const trailing = packMasonryBuffer(buffer)
  if (trailing) {
    bands.push(trailing)
  }
  return bands
}
