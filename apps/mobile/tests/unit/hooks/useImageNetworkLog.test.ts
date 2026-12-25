import { act, createElement } from 'react'
import { create } from 'react-test-renderer'

import { useImageNetworkLog } from '@/hooks/useImageNetworkLog'
import { useNetworkLogStore } from '@/store/networkLog'
import { clearNetworkLog } from '@/utils/networkLog'

type Handlers = ReturnType<typeof useImageNetworkLog>

function Probe({ onRender }: { onRender: (handlers: Handlers) => void }) {
  onRender(useImageNetworkLog('https://a.b/1.png', 'nostrImageFetch'))
  return null
}

async function mountImage() {
  const onRender = jest.fn<undefined, [Handlers]>()
  const tree = await act(() => create(createElement(Probe, { onRender })))
  const [[handlers]] = onRender.mock.calls
  return { handlers, tree }
}

const getStatuses = () =>
  useNetworkLogStore.getState().entries.map(({ status }) => status)

describe('image network log', () => {
  beforeEach(() => {
    clearNetworkLog()
  })

  it('fails load cut short by unmount', async () => {
    const { handlers, tree } = await mountImage()
    handlers.onLoadStart()
    await act(() => tree.unmount())
    expect(getStatuses()).toStrictEqual(['failed'])
  })

  it('fails load replaced by next one', async () => {
    const { handlers, tree } = await mountImage()
    handlers.onLoadStart()
    handlers.onLoadStart()
    handlers.onLoad()
    await act(() => tree.unmount())
    expect(getStatuses()).toStrictEqual(['failed', 'success'])
  })
})
