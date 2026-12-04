// Every lit surface on a dashboard reads its light from one field, the grid,
// instead of from its own bounds. Gradients are expressed in the surface's
// unit space but stretched to the field, so a gradient that ends at one
// card's right edge picks up again at the next card's left edge.

export type LightFrame = {
  x: number
  y: number
  width: number
  height: number
}

export type LightField = {
  width: number
  height: number
}

export type GradientPoint = { x: number; y: number }

export type GradientSpan = {
  start: GradientPoint
  end: GradientPoint
}

// How much dimmer the key light is at the bottom of the field than at the top.
const DEPTH_FALLOFF = 0.55

const LOCAL_SPANS: Record<
  'horizontal' | 'vertical' | 'diagonal',
  GradientSpan
> = {
  diagonal: { end: { x: 1, y: 1 }, start: { x: 0, y: 0 } },
  horizontal: { end: { x: 1, y: 0 }, start: { x: 0, y: 0 } },
  vertical: { end: { x: 0, y: 1 }, start: { x: 0, y: 0 } }
}

function isMeasured(
  frame: LightFrame | null,
  field: LightField | null
): frame is LightFrame {
  return Boolean(
    frame &&
    field &&
    frame.width > 0 &&
    frame.height > 0 &&
    field.width > 0 &&
    field.height > 0
  )
}

function axisSpan(offset: number, size: number, fieldSize: number) {
  return {
    end: (fieldSize - offset) / size,
    start: offset === 0 ? 0 : -offset / size
  }
}

export function getFieldGradientSpan(
  axis: 'horizontal' | 'vertical' | 'diagonal',
  frame: LightFrame | null,
  field: LightField | null
): GradientSpan {
  if (!isMeasured(frame, field) || !field) {
    return LOCAL_SPANS[axis]
  }
  const x = axisSpan(frame.x, frame.width, field.width)
  const y = axisSpan(frame.y, frame.height, field.height)

  if (axis === 'horizontal') {
    return { end: { x: x.end, y: 0 }, start: { x: x.start, y: 0 } }
  }
  if (axis === 'vertical') {
    return { end: { x: 0, y: y.end }, start: { x: 0, y: y.start } }
  }
  return { end: { x: x.end, y: y.end }, start: { x: x.start, y: y.start } }
}

// The light sits above the field, so a surface's top edge catches less of it
// the further down the field it starts.
export function getFieldLightScale(
  frame: LightFrame | null,
  field: LightField | null
): number {
  if (!isMeasured(frame, field) || !field) {
    return 1
  }
  const depth = Math.min(1, Math.max(0, frame.y / field.height))
  return 1 - depth * DEPTH_FALLOFF
}

export function isSameFrame(a: LightFrame | null, b: LightFrame) {
  return (
    a !== null &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height
  )
}
