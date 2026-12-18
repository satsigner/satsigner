import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { QR_COMPLEXITY_MAX, QRDisplayMode } from '@/constants/qr'
import { useAnimatedQrFrameCycle } from '@/hooks/useAnimatedQrFrameCycle'
import { usePsbtQrExport } from '@/hooks/usePsbtQrExport'
import { createPsbtQrChunks } from '@/utils/qrExport'

jest.mock<Partial<typeof import('@/hooks/useAnimatedQrFrameCycle')>>(
  '@/hooks/useAnimatedQrFrameCycle',
  () => ({ useAnimatedQrFrameCycle: jest.fn() })
)
jest.mock<typeof import('@/utils/qrExport')>('@/utils/qrExport', () => ({
  ...jest.requireActual<typeof import('@/utils/qrExport')>('@/utils/qrExport'),
  createPsbtQrChunks: jest.fn(),
  getQrAnimationIntervalMs: jest.fn(() => 1000)
}))

const mockCreateChunks = jest.mocked(createPsbtQrChunks)
const mockFrameCycle = jest.mocked(useAnimatedQrFrameCycle)
const { createPsbtQrChunks: actualCreatePsbtQrChunks } =
  jest.requireActual<typeof import('@/utils/qrExport')>('@/utils/qrExport')

type QrExport = ReturnType<typeof usePsbtQrExport>

const SINGLE_FRAME_CHUNKS = {
  [QRDisplayMode.BBQR]: ['bbqr'],
  [QRDisplayMode.RAW]: ['raw'],
  [QRDisplayMode.UR]: ['ur']
}

const PSBT_MAGIC_HEX = '70736274ff'
const MULTI_PART_PSBT_BODY_BYTES = 1200

function multiPartPsbtBase64(fillByte: number) {
  return Buffer.concat([
    Buffer.from(PSBT_MAGIC_HEX, 'hex'),
    Buffer.alloc(MULTI_PART_PSBT_BODY_BYTES, fillByte)
  ]).toString('base64')
}

type HarnessProps = { active: boolean; psbtBase64: string }

async function renderQrExport(
  initialDisplayMode: QRDisplayMode,
  initiallyActive = true,
  initialPsbtBase64 = 'cHNidP8B'
) {
  const hook: { current: QrExport | null } = { current: null }
  function Harness({ active, psbtBase64 }: HarnessProps) {
    hook.current = usePsbtQrExport(psbtBase64, initialDisplayMode, active)
    return null
  }
  const props: { current: HarnessProps } = {
    current: { active: initiallyActive, psbtBase64: initialPsbtBase64 }
  }
  const renderer: { current: ReactTestRenderer | null } = { current: null }
  await act(async () => {
    renderer.current = create(createElement(Harness, props.current))
  })
  async function update(next: Partial<HarnessProps>) {
    props.current = { ...props.current, ...next }
    await act(async () => {
      renderer.current?.update(createElement(Harness, props.current))
    })
  }
  return {
    hook,
    setActive: (active: boolean) => update({ active }),
    setPsbt: (psbtBase64: string) => update({ psbtBase64 })
  }
}

function advanceLatestFrame() {
  const [advanceFrame] = mockFrameCycle.mock.lastCall ?? []
  act(() => {
    advanceFrame?.()
  })
}

describe('usePsbtQrExport', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('reports an error for a format that could not be encoded', async () => {
    mockCreateChunks.mockReturnValue({
      [QRDisplayMode.BBQR]: [],
      [QRDisplayMode.RAW]: ['raw'],
      [QRDisplayMode.UR]: ['ur']
    })
    const { hook } = await renderQrExport(QRDisplayMode.BBQR)

    expect(hook.current?.qrErrorKey).toBe('error.qr.generation')

    act(() => {
      hook.current?.setDisplayMode(QRDisplayMode.RAW)
    })
    expect(hook.current?.qrErrorKey).toBeNull()
  })

  it('notes when max density still needs several QRs', async () => {
    mockCreateChunks.mockReturnValue({
      [QRDisplayMode.BBQR]: ['b1'],
      [QRDisplayMode.RAW]: ['p1of2 a', 'p2of2 b'],
      [QRDisplayMode.UR]: ['u1']
    })
    const { hook } = await renderQrExport(QRDisplayMode.RAW)

    expect(hook.current?.showMaxDensityNote).toBe(false)
    for (const _step of Array.from({ length: QR_COMPLEXITY_MAX })) {
      act(() => {
        hook.current?.increaseComplexity()
      })
    }
    expect(hook.current?.qrComplexity).toBe(QR_COMPLEXITY_MAX)
    expect(hook.current?.showMaxDensityNote).toBe(true)
  })

  it('encodes nothing until the modal first opens', async () => {
    mockCreateChunks.mockReturnValue(SINGLE_FRAME_CHUNKS)
    const { hook, setActive } = await renderQrExport(QRDisplayMode.RAW, false)

    expect(mockCreateChunks).not.toHaveBeenCalled()

    await setActive(true)
    expect(mockCreateChunks).toHaveBeenCalledWith(
      'cHNidP8B',
      expect.any(Number)
    )
    expect(hook.current?.qrValue).toBe('raw')
  })

  it('cycles frames without encoding the PSBT again', async () => {
    mockCreateChunks.mockReturnValue({
      [QRDisplayMode.BBQR]: ['b1'],
      [QRDisplayMode.RAW]: ['p1of2 a', 'p2of2 b'],
      [QRDisplayMode.UR]: ['u1']
    })
    const { hook } = await renderQrExport(QRDisplayMode.RAW)
    const [advanceFrame] = mockFrameCycle.mock.lastCall ?? []

    act(() => {
      advanceFrame?.()
    })

    expect(hook.current?.qrValue).toBe('p2of2 b')
    expect(mockCreateChunks).toHaveBeenCalledTimes(1)
  })

  it('plays the linear UR parts once and then fountain parts', async () => {
    mockCreateChunks.mockImplementation(actualCreatePsbtQrChunks)
    const psbtBase64 = multiPartPsbtBase64(1)
    const { hook } = await renderQrExport(QRDisplayMode.UR, true, psbtBase64)
    const linearParts = actualCreatePsbtQrChunks(
      psbtBase64,
      hook.current?.qrComplexity ?? 0
    )[QRDisplayMode.UR]

    expect(linearParts.length).toBeGreaterThan(1)
    expect(hook.current?.qrValue).toBe(linearParts[0])
    for (const linearPart of linearParts.slice(1)) {
      advanceLatestFrame()
      expect(hook.current?.qrValue).toBe(linearPart)
    }
    advanceLatestFrame()
    expect(hook.current?.qrValue).toMatch(
      new RegExp(
        `^UR:CRYPTO-PSBT/${linearParts.length + 1}-${linearParts.length}/`
      )
    )
  })

  it('restarts at the first part of a replaced PSBT', async () => {
    mockCreateChunks.mockImplementation(actualCreatePsbtQrChunks)
    const firstPsbt = multiPartPsbtBase64(1)
    const secondPsbt = multiPartPsbtBase64(2)
    const { hook, setPsbt } = await renderQrExport(
      QRDisplayMode.UR,
      true,
      firstPsbt
    )
    const complexity = hook.current?.qrComplexity ?? 0
    const firstParts = actualCreatePsbtQrChunks(firstPsbt, complexity)[
      QRDisplayMode.UR
    ]
    const secondParts = actualCreatePsbtQrChunks(secondPsbt, complexity)[
      QRDisplayMode.UR
    ]

    advanceLatestFrame()
    advanceLatestFrame()
    expect(hook.current?.qrValue).toBe(firstParts[2])

    await setPsbt(secondPsbt)
    expect(hook.current?.qrValue).toBe(secondParts[0])

    for (const secondPart of secondParts.slice(1)) {
      advanceLatestFrame()
      expect(hook.current?.qrValue).toBe(secondPart)
    }
  })

  it('restarts a PSBT that comes back before the next frame', async () => {
    mockCreateChunks.mockImplementation(actualCreatePsbtQrChunks)
    const firstPsbt = multiPartPsbtBase64(1)
    const { hook, setPsbt } = await renderQrExport(
      QRDisplayMode.UR,
      true,
      firstPsbt
    )
    const firstParts = actualCreatePsbtQrChunks(
      firstPsbt,
      hook.current?.qrComplexity ?? 0
    )[QRDisplayMode.UR]

    advanceLatestFrame()
    advanceLatestFrame()
    await setPsbt(multiPartPsbtBase64(2))
    await setPsbt(firstPsbt)
    expect(hook.current?.qrValue).toBe(firstParts[0])

    advanceLatestFrame()
    expect(hook.current?.qrValue).toBe(firstParts[1])
  })

  it('keeps showing the frames while the modal closes', async () => {
    mockCreateChunks.mockReturnValue(SINGLE_FRAME_CHUNKS)
    const { hook, setActive } = await renderQrExport(QRDisplayMode.RAW)

    await setActive(false)
    expect(hook.current?.qrErrorKey).toBeNull()
    expect(hook.current?.qrValue).toBe('raw')
  })
})
