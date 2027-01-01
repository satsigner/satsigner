import { clampImageTranslation, getAspectRatio } from '@/utils/imageZoom'

const STAGE = { height: 800, width: 400 }
const FAR = 10_000

function furthest(aspectRatio: number | undefined, scale: number) {
  return clampImageTranslation({
    aspectRatio,
    scale,
    stage: STAGE,
    x: FAR,
    y: FAR
  })
}

describe('clampImageTranslation', () => {
  it('keeps a wide image centered on the axis where it still fits', () => {
    // 400x100 on the stage, 1000x250 when zoomed.
    expect(furthest(4, 2.5)).toStrictEqual({ x: 300, y: 0 })
  })

  it('keeps a tall image centered on the axis where it still fits', () => {
    // 100x800 on the stage, 250x2000 when zoomed.
    expect(furthest(1 / 8, 2.5)).toStrictEqual({ x: 0, y: 600 })
  })

  it('stops at the edges of an image larger than the stage on both axes', () => {
    // 400x400 on the stage, 2000x2000 when zoomed.
    expect(furthest(1, 5)).toStrictEqual({ x: 800, y: 600 })
  })

  it('uses the whole stage until the image size is known', () => {
    expect(furthest(undefined, 2.5)).toStrictEqual({ x: 300, y: 600 })
  })

  it('leaves a position inside the limits alone', () => {
    expect(
      clampImageTranslation({
        aspectRatio: 1,
        scale: 5,
        stage: STAGE,
        x: -120,
        y: 80
      })
    ).toStrictEqual({ x: -120, y: 80 })
  })
})

describe('getAspectRatio', () => {
  it('has no ratio for an image without a size', () => {
    expect(getAspectRatio({ height: 100, width: 400 })).toBe(4)
    expect(getAspectRatio({ height: 0, width: 400 })).toBeUndefined()
    expect(getAspectRatio({ height: 100, width: 0 })).toBeUndefined()
  })
})
