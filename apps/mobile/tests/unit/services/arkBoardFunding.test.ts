import * as bitcoinjs from 'bitcoinjs-lib'

import {
  boardArkPsbt,
  fetchArkServerInfo,
  fetchArkTipHeight,
  getArkBoardFundingAddress,
  listArkPendingBoards
} from '@/api/ark'
import {
  ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
  ARK_BOARD_PAYJOIN_NATIVE_MISSING,
  ARK_LEGACY_BOARD_FUNDING_MISMATCH
} from '@/constants/ark'
import { t } from '@/locales'
import {
  blockMovedPaymentFeeBump,
  cosignArkBoardFunding,
  prepareArkBoardFromAccount
} from '@/services/arkBoardFunding'
import { useArkStore } from '@/store/ark'
import type { Account } from '@/types/models/Account'
import type { ArkBoardIntent } from '@/types/models/Ark'
import { buildArkBoardCosignPsbt } from '@/utils/arkBoardFunding'

jest.mock<typeof import('@/api/ark')>('@/api/ark', () => ({
  boardArkPsbt: jest.fn(),
  fetchArkServerInfo: jest.fn(),
  fetchArkTipHeight: jest.fn(),
  getArkBoardFundingAddress: jest.fn(),
  listArkPendingBoards: jest.fn()
}))
jest.mock<typeof import('@/services/arkWallet')>(
  '@/services/arkWallet',
  () => ({
    ensureArkWalletOpen: jest.fn(),
    fetchArkNextBlockFeeRate: jest.fn().mockResolvedValue(2)
  })
)
jest.mock<typeof import('@/services/transactionBuilderPrefill')>(
  '@/services/transactionBuilderPrefill',
  () => ({ prefillSendFromAccount: jest.fn() })
)
jest.mock<typeof import('@/utils/arkBoardFunding')>(
  '@/utils/arkBoardFunding',
  () => ({
    ...jest.requireActual<typeof import('@/utils/arkBoardFunding')>(
      '@/utils/arkBoardFunding'
    ),
    buildArkBoardCosignPsbt: jest.fn(),
    canAccountFundArkBoard: jest.fn().mockReturnValue(true)
  })
)

const ARK_ACCOUNT_ID = 'ark-1'
const BOARD_ADDRESS = 'tb1pboard'
const BOARD_LIFETIME_BLOCKS = 432
const BOARD_TXID = 'b'.repeat(64)
const BOARD_SESSION_LEFT_MS = 5000
const SERVER_VTXO_LIFETIME = 4320
const USER_PUBKEY = `02${'11'.repeat(32)}`
const BOARD_SESSION = {
  ephemeralServerPubkey: `03${'22'.repeat(32)}`,
  expiresAt: Date.now() + ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
  serverPubNonce: '33'.repeat(66)
}

const SERVER_INFO = {
  maxVtxoExitDepth: 12,
  minBoardAmountSats: 10_000,
  requiredBoardConfirmations: 2,
  vtxoExitDelta: 144,
  vtxoLifetime: SERVER_VTXO_LIFETIME
}

function fundingAccount(): Account {
  return {
    addresses: [],
    createdAt: new Date(0),
    displayIndex: 0,
    id: 'wallet-1',
    keyCount: 1,
    keys: [{ creationType: 'importExtendedPub', index: 0, iv: '', secret: '' }],
    keysRequired: 1,
    labels: {},
    name: 'Savings',
    network: 'signet',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date(0),
      relays: [],
      syncStart: new Date(0),
      trustedMemberDevices: []
    },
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

function boardIntent(overrides: Partial<ArkBoardIntent> = {}): ArkBoardIntent {
  return {
    address: BOARD_ADDRESS,
    arkAccountId: ARK_ACCOUNT_ID,
    expiryHeight: 1000 + BOARD_LIFETIME_BLOCKS,
    lifetimeBlocks: BOARD_LIFETIME_BLOCKS,
    serverId: 'second',
    session: BOARD_SESSION,
    userPubkey: USER_PUBKEY,
    ...overrides
  }
}

function cosign(intent: ArkBoardIntent) {
  return cosignArkBoardFunding({
    intent,
    network: 'signet',
    psbtBase64: 'psbt-base64',
    signedTxHex: 'signed-tx-hex'
  })
}

describe('arkBoardFunding service', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useArkStore.getState().clearAllData()
    useArkStore.getState().addAccount({
      bitcoinAccountId: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      id: ARK_ACCOUNT_ID,
      name: 'Ark',
      network: 'signet',
      serverId: 'second'
    })
    jest.mocked(fetchArkServerInfo).mockResolvedValue(SERVER_INFO)
    jest.mocked(listArkPendingBoards).mockResolvedValue([])
    jest.mocked(buildArkBoardCosignPsbt).mockReturnValue({
      amountSats: 50_000,
      ok: true,
      psbtBase64: 'cosign-psbt-base64',
      txid: BOARD_TXID
    })
    jest.mocked(boardArkPsbt).mockResolvedValue({
      amountSats: 50_000,
      txid: BOARD_TXID,
      vtxoId: 'vtxo-board'
    })
  })

  it('records how many blocks the new funding address has before expiry', async () => {
    jest.mocked(fetchArkTipHeight).mockResolvedValue(1000)
    jest.mocked(getArkBoardFundingAddress).mockResolvedValue({
      address: BOARD_ADDRESS,
      expiryHeight: 1000 + BOARD_LIFETIME_BLOCKS,
      session: BOARD_SESSION,
      userPubkey: USER_PUBKEY
    })

    const intent = await prepareArkBoardFromAccount({
      amountSats: 50_000,
      arkAccountId: ARK_ACCOUNT_ID,
      fundingAccount: fundingAccount()
    })

    expect(intent.lifetimeBlocks).toBe(BOARD_LIFETIME_BLOCKS)
    expect(intent.session).toStrictEqual(BOARD_SESSION)
    expect(useArkStore.getState().boardIntents[BOARD_ADDRESS]).toStrictEqual(
      intent
    )
  })

  it('judges freshness against the intent lifetime, not the server VTXO lifetime', async () => {
    jest.mocked(fetchArkTipHeight).mockResolvedValue(1100)

    await expect(cosign(boardIntent())).resolves.toBe(BOARD_TXID)
    expect(fetchArkServerInfo).not.toHaveBeenCalled()
    expect(boardArkPsbt).toHaveBeenCalledWith(
      'second',
      ARK_ACCOUNT_ID,
      'cosign-psbt-base64',
      boardIntent()
    )
  })

  it('refuses to cosign once the server cosign session has closed', async () => {
    jest.mocked(fetchArkTipHeight).mockResolvedValue(1100)
    const intent = boardIntent({
      session: { ...BOARD_SESSION, expiresAt: Date.now() - 1 }
    })

    await expect(cosign(intent)).rejects.toThrow(
      t('ark.board.cosign.error.sessionExpired')
    )
    expect(boardArkPsbt).not.toHaveBeenCalled()
  })

  it('refuses to cosign when the session closes while freshness is checked', async () => {
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now)
    try {
      jest.mocked(fetchArkTipHeight).mockImplementation(() => {
        clock.mockReturnValue(now + BOARD_SESSION_LEFT_MS)
        return Promise.resolve(1100)
      })
      const intent = boardIntent({
        session: { ...BOARD_SESSION, expiresAt: now + BOARD_SESSION_LEFT_MS }
      })

      await expect(cosign(intent)).rejects.toThrow(
        t('ark.board.cosign.error.sessionExpired')
      )
      expect(boardArkPsbt).not.toHaveBeenCalled()
    } finally {
      clock.mockRestore()
    }
  })

  it('cosigns a board already registered even after its session closed', async () => {
    jest.mocked(fetchArkTipHeight).mockResolvedValue(1100)
    jest
      .mocked(listArkPendingBoards)
      .mockResolvedValue([
        { amountSats: 50_000, txid: BOARD_TXID, vtxoId: 'vtxo-board' }
      ])
    const intent = boardIntent({
      session: { ...BOARD_SESSION, expiresAt: Date.now() - 1 }
    })

    await expect(cosign(intent)).resolves.toBe(BOARD_TXID)
    expect(boardArkPsbt).not.toHaveBeenCalled()
  })

  it('refuses to cosign once less than half the intent lifetime is left', async () => {
    jest.mocked(fetchArkTipHeight).mockResolvedValue(1300)

    await expect(cosign(boardIntent())).rejects.toThrow(
      t('ark.board.cosign.error.staleIntent')
    )
    expect(boardArkPsbt).not.toHaveBeenCalled()
  })

  describe('intents saved before bark 0.9', () => {
    const legacyIntent: ArkBoardIntent = {
      address: BOARD_ADDRESS,
      arkAccountId: ARK_ACCOUNT_ID,
      expiryHeight: 1000 + SERVER_VTXO_LIFETIME,
      keypairIndex: 3,
      serverId: 'second'
    }

    it('cosigns while half the server VTXO lifetime is left', async () => {
      jest.mocked(fetchArkTipHeight).mockResolvedValue(2000)

      await expect(cosign(legacyIntent)).resolves.toBe(BOARD_TXID)
      expect(fetchArkServerInfo).toHaveBeenCalledWith('second', ARK_ACCOUNT_ID)
    })

    it('refuses once less than half the server VTXO lifetime is left', async () => {
      jest.mocked(fetchArkTipHeight).mockResolvedValue(3500)

      await expect(cosign(legacyIntent)).rejects.toThrow(
        t('ark.board.cosign.error.staleIntent')
      )
      expect(boardArkPsbt).not.toHaveBeenCalled()
    })

    it('refuses when the server info is unavailable', async () => {
      jest.mocked(fetchArkTipHeight).mockResolvedValue(2000)
      jest.mocked(fetchArkServerInfo).mockResolvedValue(null)

      await expect(cosign(legacyIntent)).rejects.toThrow(
        t('ark.board.cosign.error.staleIntent')
      )
      expect(boardArkPsbt).not.toHaveBeenCalled()
    })

    it('maps legacy funding mismatch errors to the translated message', async () => {
      jest.mocked(fetchArkTipHeight).mockResolvedValue(2000)
      jest
        .mocked(boardArkPsbt)
        .mockRejectedValue(new Error(ARK_LEGACY_BOARD_FUNDING_MISMATCH))

      await expect(cosign(legacyIntent)).rejects.toThrow(
        t('ark.board.cosign.error.legacyFundingMismatch')
      )
    })

    it('maps missing native board methods to the translated message', async () => {
      jest.mocked(fetchArkTipHeight).mockResolvedValue(2000)
      jest
        .mocked(boardArkPsbt)
        .mockRejectedValue(new TypeError(ARK_BOARD_PAYJOIN_NATIVE_MISSING))

      await expect(cosign(legacyIntent)).rejects.toThrow(
        t('ark.board.error.payjoinNative')
      )
    })
  })
})

describe('blockMovedPaymentFeeBump', () => {
  const { testnet } = bitcoinjs.networks

  function addressFor(fill: number): string {
    return bitcoinjs.address.toBech32(Buffer.alloc(20, fill), 0, testnet.bech32)
  }

  function txPaying(address: string) {
    const tx = new bitcoinjs.Transaction()
    tx.addInput(Buffer.alloc(32, 0xaa), 0)
    tx.addOutput(bitcoinjs.address.toOutputScript(address, testnet), 1000n)
    return tx
  }

  beforeEach(() => {
    useArkStore.setState({ boardFundingTxids: [] })
  })

  it('blocks a transaction whose payment moved to another address', () => {
    const tx = txPaying(addressFor(0x44))
    blockMovedPaymentFeeBump({
      network: 'signet',
      outputs: [{ to: addressFor(0x22) }],
      signedTxHex: tx.toHex()
    })
    expect(useArkStore.getState().boardFundingTxids).toStrictEqual([tx.getId()])
  })

  it('leaves a transaction that pays the address the user entered', () => {
    blockMovedPaymentFeeBump({
      network: 'signet',
      outputs: [{ to: addressFor(0x22) }],
      signedTxHex: txPaying(addressFor(0x22)).toHex()
    })
    expect(useArkStore.getState().boardFundingTxids).toHaveLength(0)
  })
})
