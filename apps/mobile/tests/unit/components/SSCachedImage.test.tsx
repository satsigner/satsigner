import { Image } from 'expo-image'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import SSCachedImage from '@/components/SSCachedImage'
import { useNetworkLogStore } from '@/store/networkLog'
import { clearNetworkLog } from '@/utils/networkLog'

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

const getEntries = () => useNetworkLogStore.getState().entries

describe('cached image', () => {
  beforeEach(() => {
    clearNetworkLog()
  })

  it('logs load from network', async () => {
    const props = await startLoad()
    props.onLoad({ cacheType: 'none' })
    expect(getEntries()).toMatchObject([
      { event: 'nostrImageFetch', status: 'success' }
    ])
  })

  it.each(['disk', 'memory'])('drops entry on %s cache hit', async (cache) => {
    const props = await startLoad()
    props.onLoad({ cacheType: cache })
    expect(getEntries()).toStrictEqual([])
  })

  it('logs load error', async () => {
    const props = await startLoad()
    props.onError({ error: 'not found' })
    expect(getEntries()).toMatchObject([
      { error: 'not found', status: 'failed' }
    ])
  })
})
