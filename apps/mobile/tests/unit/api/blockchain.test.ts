import { MempoolOracle } from '@/api/blockchain'
import { getActiveNetworkTag } from '@/api/networkLog/recorder'

describe('mempoolOracle network log', () => {
  afterAll(() => {
    jest.restoreAllMocks()
  })

  it.each(['get', 'getText', 'getBinary'] as const)(
    'names %s fetch with event + context',
    async (method) => {
      const tags: unknown[] = []
      jest.spyOn(global, 'fetch').mockImplementation(() => {
        tags.push(getActiveNetworkTag())
        return Promise.reject(new Error('offline'))
      })
      const oracle = new MempoolOracle('https://x', 'explorer')

      await expect(oracle[method]('/blocks/tip/height')).rejects.toThrow(
        'offline'
      )

      expect(tags).toStrictEqual([
        { context: 'explorer', event: 'bitcoinBlockFetch' }
      ])
    }
  )
})
