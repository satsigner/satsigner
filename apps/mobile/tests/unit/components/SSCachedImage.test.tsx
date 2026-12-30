import { Image } from 'expo-image'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import SSCachedImage from '@/components/SSCachedImage'
import { getNetworkLogEntries, resetNetworkLog } from '@/tests/utils/networkLog'

jest.mock<Record<string, unknown>>('expo-image', () => ({
  Image: () => null
}))

async function startLoad() {
  const tree = await act(() =>
    create(createElement(SSCachedImage, { uri: 'https://a.b/1.png' }))
  )
  const { props } = tree.root.findByType(Image)
  props.onLoadStart()
  return props
}

describe('cached image', () => {
  beforeEach(() => {
    resetNetworkLog()
  })

  it('logs load from network', async () => {
    const props = await startLoad()
    await act(() => props.onLoad({ cacheType: 'none' }))
    expect(getNetworkLogEntries()).toMatchObject([
      { event: 'nostrImageFetch', status: 'success' }
    ])
  })

  it.each(['disk', 'memory'])('drops entry on %s cache hit', async (cache) => {
    const props = await startLoad()
    await act(() => props.onLoad({ cacheType: cache }))
    expect(getNetworkLogEntries()).toStrictEqual([])
  })

  it('logs load error', async () => {
    const props = await startLoad()
    props.onError({ error: 'not found' })
    expect(getNetworkLogEntries()).toMatchObject([
      { error: 'not found', status: 'failed' }
    ])
  })
})
