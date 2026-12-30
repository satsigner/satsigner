import * as bitcoinjs from 'bitcoinjs-lib'

import { t } from '@/locales'
import {
  isArkBoardPayjoinSend,
  matchingUnbroadcastBoardTxid,
  pendingBoardRowStatus,
  txidFromSignedDraft
} from '@/utils/arkBoardDeposit'

const ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'
const PAYJOIN_URI = `bitcoin:${ADDRESS}?pjos=0&pj=https://payjo.in/abc#EX1-600-OH1-mock-RK1-mock`
const TXID = 'aa'.repeat(32)

describe('txidFromSignedDraft', () => {
  it('returns undefined for invalid hex', () => {
    expect(txidFromSignedDraft(undefined, 'not-hex')).toBeUndefined()
  })

  it('takes the id of the signed transaction before the one of the PSBT', () => {
    const psbt = new bitcoinjs.Psbt()
    psbt.addInput({ hash: Buffer.alloc(32, 0x11), index: 0 })
    const signed = new bitcoinjs.Transaction()
    // What a finalized P2SH input looks like: its script is part of the txid.
    signed.addInput(
      Buffer.alloc(32, 0x11),
      0,
      undefined,
      Buffer.from('51', 'hex')
    )

    expect(txidFromSignedDraft(psbt.toBase64(), signed.toHex())).toBe(
      signed.getId()
    )
  })

  it('takes the id of the PSBT when there is no transaction', () => {
    const psbt = new bitcoinjs.Psbt()
    psbt.addInput({ hash: Buffer.alloc(32, 0x11), index: 0 })

    expect(txidFromSignedDraft(psbt.toBase64(), undefined)).toMatch(
      /^[0-9a-f]{64}$/
    )
  })
})

describe('matchingUnbroadcastBoardTxid', () => {
  it('matches the active linked draft when it is signed and unbroadcast', () => {
    expect(
      matchingUnbroadcastBoardTxid({
        activeAccountId: 'btc-1',
        activeBroadcasted: false,
        activeTxid: TXID,
        linkedAccountId: 'btc-1',
        pendingTxids: [TXID],
        savedDraftTxid: undefined
      })
    ).toBe(TXID)
  })

  it('does not match after the linked draft was broadcast', () => {
    expect(
      matchingUnbroadcastBoardTxid({
        activeAccountId: 'btc-1',
        activeBroadcasted: true,
        activeTxid: TXID,
        linkedAccountId: 'btc-1',
        pendingTxids: [TXID],
        savedDraftTxid: undefined
      })
    ).toBeUndefined()
  })

  it('matches a saved draft when the builder is on another account', () => {
    expect(
      matchingUnbroadcastBoardTxid({
        activeAccountId: 'other',
        activeBroadcasted: false,
        activeTxid: undefined,
        linkedAccountId: 'btc-1',
        pendingTxids: [TXID],
        savedDraftTxid: TXID
      })
    ).toBe(TXID)
  })

  it('does not match an original draft whose txid is not the pending board', () => {
    expect(
      matchingUnbroadcastBoardTxid({
        activeAccountId: 'btc-1',
        activeBroadcasted: false,
        activeTxid: 'bb'.repeat(32),
        linkedAccountId: 'btc-1',
        pendingTxids: [TXID],
        savedDraftTxid: undefined
      })
    ).toBeUndefined()
  })
})

describe('pendingBoardRowStatus', () => {
  it('marks only the unbroadcast linked draft row as waiting_broadcast', () => {
    expect(
      pendingBoardRowStatus({
        hasLinkedAccount: true,
        resumeTxid: TXID,
        txid: TXID
      })
    ).toBe('waiting_broadcast')
    expect(
      pendingBoardRowStatus({
        hasLinkedAccount: true,
        resumeTxid: TXID,
        txid: 'bb'.repeat(32)
      })
    ).toBe('confirming')
  })

  it('marks rows as confirming when there is no linked account or resume txid', () => {
    expect(
      pendingBoardRowStatus({
        hasLinkedAccount: false,
        resumeTxid: TXID,
        txid: TXID
      })
    ).toBe('confirming')
    expect(
      pendingBoardRowStatus({
        hasLinkedAccount: true,
        resumeTxid: undefined,
        txid: TXID
      })
    ).toBe('confirming')
  })
})

describe('isArkBoardPayjoinSend', () => {
  it('requires a payjoin URI and the board payjoin output label', () => {
    expect(
      isArkBoardPayjoinSend(
        [{ label: t('ark.board.payjoinFundLabel') }],
        PAYJOIN_URI
      )
    ).toBe(true)
    expect(
      isArkBoardPayjoinSend(
        [{ label: t('ark.board.depositLabel') }],
        PAYJOIN_URI
      )
    ).toBe(false)
    expect(
      isArkBoardPayjoinSend(
        [{ label: t('ark.board.payjoinFundLabel') }],
        undefined
      )
    ).toBe(false)
  })
})
