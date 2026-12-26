import { useState } from 'react'

import { ANIMATED_QR_DEFAULT_ECL } from '@/constants/qr'
import { useAnimatedQrFrameCycle } from '@/hooks/useAnimatedQrFrameCycle'
import {
  getStaticTokenQrEcl,
  getTokenQrFrames,
  isTokenLongForStaticQr
} from '@/utils/ecashTokenQr'

const FRAME_INTERVAL_MS = 500

type TokenQrMode = 'animated' | 'static'

export function useEcashTokenQr(token: string) {
  const [selectedMode, setSelectedMode] = useState<TokenQrMode | null>(null)
  const [frameCount, setFrameCount] = useState(0)

  const frames = getTokenQrFrames(token)
  const totalFrames = frames.length
  const canAnimate = totalFrames > 1
  const isLong = canAnimate && isTokenLongForStaticQr(token)
  const mode = canAnimate
    ? (selectedMode ?? (isLong ? 'animated' : 'static'))
    : 'static'
  const isAnimated = mode === 'animated'
  const frameIndex = frameCount % totalFrames

  useAnimatedQrFrameCycle(
    () => setFrameCount((count) => count + 1),
    FRAME_INTERVAL_MS,
    isAnimated
  )

  return {
    canAnimate,
    ecl: isAnimated ? ANIMATED_QR_DEFAULT_ECL : getStaticTokenQrEcl(token),
    frameNumber: frameIndex + 1,
    isAnimated,
    isLong,
    mode,
    setSelectedMode,
    totalFrames,
    value: isAnimated ? frames[frameIndex] : token
  }
}
