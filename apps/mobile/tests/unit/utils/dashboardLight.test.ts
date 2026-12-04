import {
  getFieldGradientSpan,
  getFieldLightScale,
  isSameFrame
} from '@/utils/dashboardLight'

const FIELD = { height: 400, width: 300 }

describe('dashboardLight', () => {
  it('falls back to the surface bounds until it is measured', () => {
    expect(getFieldGradientSpan('horizontal', null, FIELD)).toStrictEqual({
      end: { x: 1, y: 0 },
      start: { x: 0, y: 0 }
    })
    expect(
      getFieldLightScale({ height: 50, width: 50, x: 0, y: 200 }, null)
    ).toBe(1)
  })

  it('stretches a horizontal gradient so neighbours continue each other', () => {
    const left = { height: 100, width: 150, x: 0, y: 0 }
    const right = { height: 100, width: 150, x: 150, y: 0 }

    expect(getFieldGradientSpan('horizontal', left, FIELD)).toStrictEqual({
      end: { x: 2, y: 0 },
      start: { x: 0, y: 0 }
    })
    expect(getFieldGradientSpan('horizontal', right, FIELD)).toStrictEqual({
      end: { x: 1, y: 0 },
      start: { x: -1, y: 0 }
    })
  })

  it('stretches vertical and diagonal gradients across the field height', () => {
    const lower = { height: 100, width: 300, x: 0, y: 200 }

    expect(getFieldGradientSpan('vertical', lower, FIELD)).toStrictEqual({
      end: { x: 0, y: 2 },
      start: { x: 0, y: -2 }
    })
    expect(getFieldGradientSpan('diagonal', lower, FIELD)).toStrictEqual({
      end: { x: 1, y: 2 },
      start: { x: 0, y: -2 }
    })
  })

  it('dims the key light with depth in the field', () => {
    const top = getFieldLightScale({ height: 50, width: 50, x: 0, y: 0 }, FIELD)
    const bottom = getFieldLightScale(
      { height: 50, width: 50, x: 0, y: 400 },
      FIELD
    )
    expect(top).toBe(1)
    expect(bottom).toBeCloseTo(0.45)
  })

  it('compares frames by value', () => {
    const frame = { height: 1, width: 2, x: 3, y: 4 }
    expect(isSameFrame(null, frame)).toBe(false)
    expect(isSameFrame({ ...frame }, frame)).toBe(true)
  })
})
