import { toast } from 'sonner-native'

import { ElectrumUnreachableError } from '@/api/electrumReachability'
import { ElectrumUtxosRefusedError } from '@/api/electrumRefusal'
import {
  createSyncFailureBatch,
  reportSyncFailure
} from '@/utils/syncFailureToasts'

const mockToastError = jest.mocked(toast.error)

describe('sync failure toasts', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('shows one toast for a batch of accounts behind a dead server', () => {
    const batch = createSyncFailureBatch()
    for (const name of ['Fafe', 'Support', 'Admin B26']) {
      batch.report(name, new ElectrumUnreachableError('192.168.0.13:50001'))
    }
    expect(mockToastError).not.toHaveBeenCalled()

    batch.flush()

    expect(mockToastError).toHaveBeenCalledTimes(1)
    expect(mockToastError.mock.calls[0][0]).toContain('192.168.0.13:50001')
    expect(mockToastError.mock.calls[0][1]).toMatchObject({
      description: expect.stringContaining('3')
    })
  })

  it('empties the batch once flushed', () => {
    const batch = createSyncFailureBatch()
    batch.report('Fafe', new Error('timeout'))
    batch.flush()
    batch.flush()

    expect(mockToastError).toHaveBeenCalledTimes(1)
  })

  it('shows a single account failure right away', () => {
    reportSyncFailure('Fafe', new Error('timeout'))

    expect(mockToastError).toHaveBeenCalledTimes(1)
    expect(mockToastError.mock.calls[0][0]).toContain('Fafe')
  })

  it('says that the server refused and suggests another one', () => {
    reportSyncFailure(
      'Fafe',
      new ElectrumUtxosRefusedError('electrum.example.com', { code: 1 })
    )

    expect(mockToastError).toHaveBeenCalledWith(
      "electrum.example.com can't list the coins of this address",
      {
        description: "Fafe wasn't synced. Choose another server in Settings."
      }
    )
  })

  it('sums up the accounts that one server refused', () => {
    const batch = createSyncFailureBatch()
    for (const name of ['Fafe', 'Support', 'Savings']) {
      batch.report(
        name,
        new ElectrumUtxosRefusedError('electrum.example.com', { code: 1 })
      )
    }
    batch.flush()

    expect(mockToastError.mock.calls).toStrictEqual([
      [
        "electrum.example.com can't list the coins of this address",
        {
          description:
            "3 accounts weren't synced. Choose another server in Settings."
        }
      ]
    ])
  })

  it('blames the connection only when the server is unreachable', () => {
    reportSyncFailure('Fafe', { code: -32_600, message: 'history too large' })
    reportSyncFailure('Savings', new ElectrumUnreachableError('10.0.0.2:50001'))

    const [refused, unreachable] = mockToastError.mock.calls.map((call) =>
      JSON.stringify(call)
    )
    expect(refused).not.toContain('connection')
    expect(refused).toContain('history too large')
    expect(unreachable).toContain('Check your connection')
  })
})
