import { checkMeltQuote, meltProofs, swapProofsForMelt } from '@/api/ecash'
import { payMeltQuote } from '@/services/ecash/payMeltQuote'
import { settlePendingMelts } from '@/services/ecash/pendingMelts'
import { useEcashStore } from '@/store/ecash'
import type {
  EcashChangeOutput,
  EcashMeltResult,
  EcashProof,
  MeltQuote
} from '@/types/models/Ecash'

jest.mock<Partial<typeof import('@/api/ecash')>>('@/api/ecash', () => ({
  __esModule: true,
  checkMeltQuote: jest.fn(),
  getMintBalance: (mintUrl: string, proofs: EcashProof[]) =>
    proofs
      .filter((p) => p.mintUrl === mintUrl)
      .reduce((sum, p) => sum + p.amount, 0),
  meltProofs: jest.fn(),
  swapProofsForMelt: jest.fn()
}))

jest.mock<typeof import('@/services/ecash/walletOptions')>(
  '@/services/ecash/walletOptions',
  () => ({
    __esModule: true,
    getEcashCounters: jest.fn(() => []),
    getEcashSeed: jest.fn(),
    getEcashWalletOptions: jest.fn().mockResolvedValue({})
  })
)

jest.mock<typeof import('@/utils/crypto')>('@/utils/crypto', () => ({
  ...jest.requireActual<typeof import('@/utils/crypto')>('@/utils/crypto'),
  randomKey: jest.fn(() => Promise.resolve('random'))
}))

const ACCOUNT = 'acc'
const MINT_URL = 'https://mint.example'
const QUOTE: MeltQuote = {
  amount: 10,
  expiry: 0,
  fee_reserve: 2,
  invoice: 'lnbc100n1invoice',
  mintUrl: MINT_URL,
  paid: false,
  quote: 'quote-1'
}

function proof(secret: string, amount: number): EcashProof {
  return { C: `c-${secret}`, amount, id: 'ks1', mintUrl: MINT_URL, secret }
}

const INPUT = proof('input', 64)
const OTHER = proof('other', 8)
const KEEP = proof('keep', 52)
const SEND = proof('send', 12)
const CHANGE = proof('change', 1)
const CHANGE_OUTPUT: EcashChangeOutput = {
  B_: 'b',
  amount: 0,
  blindingFactor: '7',
  id: 'ks1',
  secret: '00'
}

function pay() {
  return payMeltQuote({
    accountId: ACCOUNT,
    options: {},
    proofs: [INPUT],
    quote: QUOTE
  })
}

function storedProofs() {
  return useEcashStore.getState().proofs[ACCOUNT]
}

function storedMelt() {
  return useEcashStore.getState().transactions[ACCOUNT]?.[0]
}

function storedMintBalance() {
  return useEcashStore.getState().mints[ACCOUNT]?.[0].balance
}

describe('payMeltQuote', () => {
  beforeEach(() => {
    const store = useEcashStore.getState()
    store.clearAllData()
    store.addAccount({
      createdAt: '2026-01-01T00:00:00.000Z',
      hasSeed: false,
      id: ACCOUNT,
      name: ACCOUNT
    })
    store.addMint(ACCOUNT, {
      balance: 72,
      isConnected: true,
      keysets: [],
      url: MINT_URL
    })
    store.addProofs(ACCOUNT, [INPUT, OTHER])
    store.addMeltQuote(ACCOUNT, QUOTE)
    jest
      .mocked(swapProofsForMelt)
      .mockResolvedValue({ keep: [KEEP], send: [SEND] })
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('stores the swapped proofs before the payment has an outcome', async () => {
    const { promise: outcome, resolve: finishPayment } =
      Promise.withResolvers<EcashMeltResult>()
    const { promise: started, resolve: markStarted } =
      Promise.withResolvers<undefined>()
    jest.mocked(meltProofs).mockImplementation(() => {
      markStarted(undefined)
      return outcome
    })

    const payment = pay()
    await started

    expect(storedProofs()).toStrictEqual([OTHER, KEEP])
    expect(storedMintBalance()).toBe(60)
    expect(storedMelt()).toMatchObject({
      invoice: QUOTE.invoice,
      quoteId: QUOTE.quote,
      reservedProofs: [SEND],
      status: 'pending'
    })
    await expect(settlePendingMelts()).resolves.toStrictEqual([])
    expect(checkMeltQuote).not.toHaveBeenCalled()

    finishPayment({ change: [], status: 'paid' })
    await payment
  })

  it('settles the transaction and adds the change of a paid melt', async () => {
    jest
      .mocked(meltProofs)
      .mockResolvedValue({ change: [CHANGE], status: 'paid' })

    await pay()

    expect(meltProofs).toHaveBeenCalledWith(
      ACCOUNT,
      QUOTE,
      [SEND],
      expect.any(Function),
      {}
    )
    expect(storedProofs()).toStrictEqual([OTHER, KEEP, CHANGE])
    expect(storedMintBalance()).toBe(61)
    expect(storedMelt()).toMatchObject({
      reservedProofs: undefined,
      status: 'settled'
    })
    expect(useEcashStore.getState().quotes[ACCOUNT]?.melt).toStrictEqual([])
  })

  it('returns the reserved proofs when the payment fails', async () => {
    jest.mocked(meltProofs).mockResolvedValue({ status: 'unpaid' })

    await expect(pay()).rejects.toMatchObject({
      failure: { reason: 'meltUnpaid' }
    })

    expect(storedProofs()).toStrictEqual([OTHER, KEEP, SEND])
    expect(storedMelt()).toMatchObject({ status: 'failed' })
  })

  it('returns the reserved proofs when the mint rejects the melt', async () => {
    const meltError = new Error('Lightning payment failed')
    jest.mocked(meltProofs).mockRejectedValue(meltError)

    await expect(pay()).rejects.toBe(meltError)

    expect(storedProofs()).toStrictEqual([OTHER, KEEP, SEND])
    expect(storedMelt()).toMatchObject({ status: 'failed' })
  })

  it('leaves a pending payment to the pending melt runner', async () => {
    jest
      .mocked(meltProofs)
      .mockImplementation((_account, _quote, _proofs, onChangeOutputs) => {
        onChangeOutputs([CHANGE_OUTPUT])
        return Promise.resolve({ status: 'pending' })
      })
    jest
      .mocked(checkMeltQuote)
      .mockResolvedValue({ change: [CHANGE], status: 'paid' })

    await expect(pay()).rejects.toMatchObject({
      failure: { reason: 'meltPending' }
    })
    expect(storedMelt()).toMatchObject({ status: 'pending' })

    await expect(settlePendingMelts()).resolves.toStrictEqual(['paid'])
    expect(checkMeltQuote).toHaveBeenCalledWith(
      ACCOUNT,
      MINT_URL,
      QUOTE.quote,
      [CHANGE_OUTPUT],
      {}
    )
    expect(storedProofs()).toStrictEqual([OTHER, KEEP, CHANGE])
    expect(storedMelt()?.changeOutputs).toBeUndefined()
  })

  it('changes nothing when the swap fails', async () => {
    jest.mocked(swapProofsForMelt).mockRejectedValue(new Error('mint offline'))

    await expect(pay()).rejects.toThrow('mint offline')

    expect(storedProofs()).toStrictEqual([INPUT, OTHER])
    expect(storedMelt()).toBeUndefined()
  })
})
