type LabelSpacing = {
  lineHeight: number
  /** Lowest `top` that still keeps a label inside the chart. */
  maxTop: number
}

/**
 * Spreads label positions so that no two overlap. `tops` runs from the lowest
 * label on the chart to the highest one, and so does the result.
 */
function spaceLabelTops(
  tops: readonly number[],
  { lineHeight, maxTop }: LabelSpacing
): number[] {
  const spaced = [...tops]

  for (let index = spaced.length - 2; index >= 0; index -= 1) {
    spaced[index] = Math.max(spaced[index], spaced[index + 1] + lineHeight)
  }

  for (const [index, top] of spaced.entries()) {
    const limit = index === 0 ? maxTop : spaced[index - 1] - lineHeight
    spaced[index] = Math.max(0, Math.min(top, limit))
  }

  return spaced
}

export { spaceLabelTops }
