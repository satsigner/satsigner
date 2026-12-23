import { spaceLabelTops } from '@/utils/chartLabels'

const SPACING = { lineHeight: 13, maxTop: 280 }

describe('spaceLabelTops', () => {
  it('leaves labels alone that are far enough apart', () => {
    expect(spaceLabelTops([200, 150, 40], SPACING)).toStrictEqual([
      200, 150, 40
    ])
  })

  it('moves a label down when the one above is too close', () => {
    expect(spaceLabelTops([152, 150], SPACING)).toStrictEqual([163, 150])
  })

  it('stacks labels upwards when they all sit at the bottom', () => {
    expect(spaceLabelTops([280, 279, 278, 277], SPACING)).toStrictEqual([
      280, 267, 254, 241
    ])
  })

  it('returns nothing for no labels', () => {
    expect(spaceLabelTops([], SPACING)).toStrictEqual([])
  })
})
