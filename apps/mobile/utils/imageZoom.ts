import { clamp } from '@/utils/worklet'

type Size = { height: number; width: number }

type ImageTranslationParams = {
  aspectRatio: number | undefined
  scale: number
  stage: Size
  x: number
  y: number
}

function getAspectRatio({ height, width }: Size) {
  return width > 0 && height > 0 ? width / height : undefined
}

/** Size an image takes on the stage with `resizeMode="contain"`. */
function getContainedSize(aspectRatio: number | undefined, stage: Size): Size {
  'worklet'
  if (aspectRatio === undefined) {
    return stage
  }
  return {
    height: Math.min(stage.height, stage.width / aspectRatio),
    width: Math.min(stage.width, stage.height * aspectRatio)
  }
}

/** Stops a zoomed image at its own edges; centers it on an axis it fits in. */
function clampImageTranslation({
  aspectRatio,
  scale,
  stage,
  x,
  y
}: ImageTranslationParams) {
  'worklet'
  const image = getContainedSize(aspectRatio, stage)
  const maxX = Math.max(0, (image.width * scale - stage.width) / 2)
  const maxY = Math.max(0, (image.height * scale - stage.height) / 2)
  return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) }
}

export { clampImageTranslation, getAspectRatio }
