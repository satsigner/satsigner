import { createElement } from 'react'
import { Image } from 'react-native'
import { act, create } from 'react-test-renderer'

import SSRemoteImage from '@/components/SSRemoteImage'
import { useNetworkLogStore } from '@/store/networkLog'
import { clearNetworkLog } from '@/utils/networkLog'

const URI = 'https://a.b/1.png'

async function loadImage() {
  const onLoad = jest.fn()
  const tree = await act(() =>
    create(createElement(SSRemoteImage, { onLoad, uri: URI }))
  )
  const { props } = tree.root.findByType(Image)
  await act(async () => {
    props.onLoadStart()
    await props.onLoad({ nativeEvent: {} })
  })
  return onLoad
}

const getEntries = () => useNetworkLogStore.getState().entries

describe('remote image', () => {
  beforeEach(() => {
    clearNetworkLog()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('logs load from network', async () => {
    jest.spyOn(Image, 'queryCache').mockResolvedValue({})
    const onLoad = await loadImage()
    expect(getEntries()).toMatchObject([{ status: 'success', url: URI }])
    expect(onLoad).toHaveBeenCalledTimes(1)
  })

  it('drops entry on cache hit', async () => {
    jest.spyOn(Image, 'queryCache').mockResolvedValue({ [URI]: 'disk' })
    await loadImage()
    expect(getEntries()).toStrictEqual([])
  })

  it('settles finished load, not next one, on late cache answer', async () => {
    const query: { answer?: (cached: Record<string, 'disk'>) => void } = {}
    jest.spyOn(Image, 'queryCache').mockReturnValue(
      new Promise((resolve) => {
        query.answer = resolve
      })
    )
    const tree = await act(() =>
      create(createElement(SSRemoteImage, { uri: URI }))
    )
    const { props } = tree.root.findByType(Image)
    props.onLoadStart()
    props.onLoad({ nativeEvent: {} })

    // Next image of a recycled row.
    props.onLoadStart()
    await act(() => query.answer?.({}))
    expect(getEntries().map(({ status }) => status)).toStrictEqual([
      'success',
      'pending'
    ])
    await act(() => tree.unmount())
    expect(getEntries().map(({ status }) => status)).toStrictEqual([
      'success',
      'failed'
    ])
  })

  it('logs load when cache query fails', async () => {
    jest.spyOn(Image, 'queryCache').mockRejectedValue(new Error('no module'))
    await loadImage()
    expect(getEntries()).toMatchObject([{ status: 'success' }])
  })
})
