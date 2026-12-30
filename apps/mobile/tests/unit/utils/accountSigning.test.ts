import { BdkWallet, Network, Psbt } from 'react-native-bdk-sdk'

import { signTransaction, signTransactionWithSecret } from '@/api/bdk'
import type { Account } from '@/types/models/Account'
import {
  resolveKeySecret,
  signAccountPsbt,
  signAccountTransaction
} from '@/utils/accountSigning'
import { decryptAccountKeySecret } from '@/utils/decryption'

jest.mock<typeof import('@/api/bdk')>('@/api/bdk', () => ({
  signTransaction: jest.fn(() => true),
  signTransactionWithSecret: jest.fn(() => Promise.resolve(true))
}))
jest.mock<typeof import('@/utils/decryption')>('@/utils/decryption', () => ({
  decryptAccountKeySecret: jest.fn()
}))

const ENVELOPE = {
  cipher: 'c',
  iv: 'i',
  kdf: 'pbkdf2:i=1',
  salt: 's',
  tag: 't',
  v: 1 as const
}

function makeAccount(passwordProtected: boolean): Account {
  return {
    addresses: [],
    createdAt: new Date('2024-01-01'),
    displayIndex: 0,
    id: 'acc-1',
    keyCount: 1,
    keys: [
      {
        creationType: 'importMnemonic',
        index: 0,
        iv: '',
        scriptVersion: 'P2WPKH',
        secret: ''
      }
    ],
    keysRequired: 1,
    labels: {},
    name: 'Savings',
    network: 'signet',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date(),
      relays: [],
      syncStart: new Date(),
      trustedMemberDevices: []
    },
    passwordProtected,
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [],
    utxos: []
  }
}

describe('signAccountPsbt', () => {
  const wallet = new BdkWallet('', undefined, Network.Signet, '')
  const psbt = new Psbt('cHNidP8BAA==')

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('signs with the loaded wallet and asks nothing for an unprotected account', async () => {
    const requestSecrets = jest.fn()

    await expect(
      signAccountPsbt({
        account: makeAccount(false),
        psbt,
        reason: 'sign',
        requestSecrets,
        wallet
      })
    ).resolves.toBe('finalized')

    expect(requestSecrets).not.toHaveBeenCalled()
    expect(signTransaction).toHaveBeenCalledWith(psbt, wallet)
  })

  it('asks for the password on every signature of a protected account', async () => {
    const requestSecrets = jest.fn().mockResolvedValue([{ mnemonic: 'seed' }])
    const account = makeAccount(true)

    await signAccountPsbt({
      account,
      psbt,
      reason: 'sign',
      requestSecrets,
      wallet
    })
    await signAccountPsbt({
      account,
      psbt,
      reason: 'sign',
      requestSecrets,
      wallet
    })

    expect(requestSecrets).toHaveBeenCalledTimes(2)
    expect(signTransactionWithSecret).toHaveBeenCalledWith(
      psbt,
      wallet,
      expect.objectContaining({ secret: { mnemonic: 'seed' } }),
      Network.Signet
    )
    expect(signTransaction).not.toHaveBeenCalled()
  })

  it('signs nothing when the prompt is cancelled', async () => {
    const requestSecrets = jest.fn().mockResolvedValue(null)

    await expect(
      signAccountPsbt({
        account: makeAccount(true),
        psbt,
        reason: 'sign',
        requestSecrets,
        wallet
      })
    ).resolves.toBe('cancelled')

    expect(signTransactionWithSecret).not.toHaveBeenCalled()
    expect(signTransaction).not.toHaveBeenCalled()
  })
})

describe('signAccountTransaction', () => {
  const params = {
    account: makeAccount(false),
    psbtBase64: 'cHNidP8BAA==',
    reason: 'sign',
    requestSecrets: jest.fn(),
    wallet: new BdkWallet('', undefined, Network.Signet, '')
  }

  it('returns the transaction once every input is signed', async () => {
    await expect(signAccountTransaction(params)).resolves.toMatchObject({
      status: 'signed'
    })
  })

  it('fails when the account cannot sign every input', async () => {
    jest.mocked(signTransaction).mockReturnValueOnce(false)

    await expect(signAccountTransaction(params)).resolves.toStrictEqual({
      status: 'failed'
    })
  })

  it('fails when the wallet refuses the PSBT', async () => {
    jest.mocked(signTransaction).mockImplementationOnce(() => {
      throw new Error('missing previous transaction')
    })

    await expect(signAccountTransaction(params)).resolves.toStrictEqual({
      status: 'failed'
    })
  })

  it('reports a cancelled password prompt', async () => {
    await expect(
      signAccountTransaction({
        ...params,
        account: makeAccount(true),
        requestSecrets: jest.fn().mockResolvedValue(null)
      })
    ).resolves.toStrictEqual({ status: 'cancelled' })
  })
})

describe('resolveKeySecret', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('returns an unlocked secret without asking', async () => {
    jest.mocked(decryptAccountKeySecret).mockResolvedValue({ mnemonic: 'seed' })
    const requestSecrets = jest.fn()

    await expect(
      resolveKeySecret({
        account: makeAccount(false),
        keyIndex: 0,
        reason: 'export',
        requestSecrets
      })
    ).resolves.toStrictEqual({ mnemonic: 'seed' })
    expect(requestSecrets).not.toHaveBeenCalled()
  })

  it('asks for the password when the key is locked', async () => {
    jest
      .mocked(decryptAccountKeySecret)
      .mockResolvedValue({ extendedPublicKey: 'xpub', locked: ENVELOPE })
    const requestSecrets = jest.fn().mockResolvedValue([{ mnemonic: 'seed' }])

    await expect(
      resolveKeySecret({
        account: makeAccount(true),
        keyIndex: 0,
        reason: 'export',
        requestSecrets
      })
    ).resolves.toStrictEqual({ mnemonic: 'seed' })
  })
})
