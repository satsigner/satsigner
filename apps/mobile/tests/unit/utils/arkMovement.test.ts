import type {
  ArkMovement,
  ArkMovementEvent,
  ArkMovementStatus
} from '@/types/models/Ark'
import {
  formatArkInvoiceLabel,
  formatArkMovementMetadata,
  getArkMovementAmountSats,
  getArkMovementCounterparty,
  getArkMovementKind,
  getArkMovementLabelRef,
  getArkMovementTxids,
  getArkRefreshVtxoCounts,
  getArkRefreshVtxoLabel,
  getQueuedRefreshInputVtxoIds,
  isArkRefreshMovement,
  isLightningMovement,
  isMutedArkMovement,
  isStaleArkExitMovement,
  parseArkCounterparty,
  selectArkRefreshes,
  selectArkTransactions,
  shouldAnnounceArkReceive,
  sortArkMovements,
  truncateArkCounterparty
} from '@/utils/arkMovement'

function buildMovement(overrides: Partial<ArkMovement> = {}): ArkMovement {
  return {
    completedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    effectiveBalanceSats: 0,
    exitedVtxoIds: [],
    id: 1,
    inputVtxoIds: [],
    intendedBalanceSats: 0,
    metadataJson: '',
    offchainFeeSats: 0,
    outputVtxoIds: [],
    receivedOnAddresses: [],
    sentToAddresses: [],
    status: 'successful' satisfies ArkMovementStatus,
    subsystemKind: 'arkoor',
    subsystemName: 'bark.send',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  }
}

describe('arkMovement utils', () => {
  describe('getArkMovementKind', () => {
    it('returns refresh when subsystem name contains "refresh"', () => {
      const movement = buildMovement({
        effectiveBalanceSats: -500,
        subsystemName: 'bark.refresh'
      })
      expect(getArkMovementKind(movement)).toBe('refresh')
    })

    it('returns receive for positive effective balance', () => {
      const movement = buildMovement({ effectiveBalanceSats: 1000 })
      expect(getArkMovementKind(movement)).toBe('receive')
    })

    it('returns send for negative effective balance', () => {
      const movement = buildMovement({ effectiveBalanceSats: -1000 })
      expect(getArkMovementKind(movement)).toBe('send')
    })

    it('returns board for boarding movements even with positive balance', () => {
      const movement = buildMovement({
        effectiveBalanceSats: 1000,
        subsystemKind: 'board',
        subsystemName: 'bark.board'
      })
      expect(getArkMovementKind(movement)).toBe('board')
    })

    it('returns offboard instead of send for offboarding movements', () => {
      const movement = buildMovement({
        effectiveBalanceSats: -1000,
        subsystemKind: 'offboard',
        subsystemName: 'bark.offboard'
      })
      expect(getArkMovementKind(movement)).toBe('offboard')
    })

    it('returns refresh when only a fee was paid (balance + fee == 0)', () => {
      const movement = buildMovement({
        effectiveBalanceSats: -100,
        offchainFeeSats: 100
      })
      expect(getArkMovementKind(movement)).toBe('refresh')
    })

    it('falls back to send when failed lightning_send rolled back balance', () => {
      const movement = buildMovement({
        effectiveBalanceSats: 0,
        intendedBalanceSats: -1000,
        status: 'failed',
        subsystemKind: 'invoice',
        subsystemName: 'bark.lightning_send'
      })
      expect(getArkMovementKind(movement)).toBe('send')
    })

    it('falls back to receive when failed receive has zero effective balance', () => {
      const movement = buildMovement({
        effectiveBalanceSats: 0,
        intendedBalanceSats: 1000,
        status: 'failed'
      })
      expect(getArkMovementKind(movement)).toBe('receive')
    })

    it('returns refresh when both balances are zero', () => {
      const movement = buildMovement()
      expect(getArkMovementKind(movement)).toBe('refresh')
    })
  })

  describe('isArkRefreshMovement', () => {
    it('matches the refresh subsystem kind of round movements', () => {
      expect(
        isArkRefreshMovement({
          subsystemKind: 'refresh',
          subsystemName: 'bark.round'
        })
      ).toBe(true)
    })

    it('matches subsystem names containing "refresh" case-insensitively', () => {
      expect(
        isArkRefreshMovement({
          subsystemKind: 'round',
          subsystemName: 'Bark.Refresh'
        })
      ).toBe(true)
    })

    it('rejects unrelated subsystems', () => {
      expect(
        isArkRefreshMovement({
          subsystemKind: 'arkoor',
          subsystemName: 'bark.send'
        })
      ).toBe(false)
      expect(
        isArkRefreshMovement({
          subsystemKind: 'send_onchain',
          subsystemName: 'bark.round'
        })
      ).toBe(false)
    })
  })

  describe('selectArkTransactions', () => {
    it('keeps only send and receive movements', () => {
      const movements = [
        buildMovement({ effectiveBalanceSats: 1000, id: 1 }),
        buildMovement({ id: 2, subsystemName: 'bark.refresh' }),
        buildMovement({ effectiveBalanceSats: -1000, id: 3 })
      ]
      const result = selectArkTransactions(movements)
      expect(result.map((m) => m.id)).toStrictEqual([1, 3])
    })
  })

  describe('selectArkRefreshes', () => {
    it('keeps only refresh movements', () => {
      const movements = [
        buildMovement({ effectiveBalanceSats: 1000, id: 1 }),
        buildMovement({ id: 2, subsystemName: 'bark.refresh' }),
        buildMovement({ effectiveBalanceSats: -1000, id: 3 })
      ]
      const result = selectArkRefreshes(movements)
      expect(result.map((m) => m.id)).toStrictEqual([2])
    })
  })

  describe('getArkRefreshVtxoCounts', () => {
    it('returns input and output vtxo counts', () => {
      const movement = buildMovement({
        inputVtxoIds: ['a', 'b', 'c', 'd'],
        outputVtxoIds: ['e']
      })
      expect(getArkRefreshVtxoCounts(movement)).toStrictEqual({
        inputs: 4,
        outputs: 1
      })
    })

    it('returns zeros when both sides are empty', () => {
      expect(getArkRefreshVtxoCounts(buildMovement())).toStrictEqual({
        inputs: 0,
        outputs: 0
      })
    })
  })

  describe('getArkRefreshVtxoLabel', () => {
    it('shows consolidation when both sides have vtxos', () => {
      const movement = buildMovement({
        inputVtxoIds: ['a', 'b', 'c', 'd'],
        outputVtxoIds: ['e']
      })
      expect(getArkRefreshVtxoLabel(movement)).toBe('4 → 1 VTXOs')
    })

    it('falls back to the non-empty count when one side is empty', () => {
      const movement = buildMovement({
        inputVtxoIds: [],
        outputVtxoIds: ['a', 'b', 'c']
      })
      expect(getArkRefreshVtxoLabel(movement)).toBe('3 VTXOs')
    })

    it('falls back to the refresh label when both sides are empty', () => {
      expect(getArkRefreshVtxoLabel(buildMovement())).toBe('Refresh')
    })
  })

  describe('sortArkMovements', () => {
    const movements = [
      buildMovement({ createdAt: '2026-01-02T00:00:00.000Z', id: 1 }),
      buildMovement({ createdAt: '2026-01-03T00:00:00.000Z', id: 2 }),
      buildMovement({ createdAt: '2026-01-01T00:00:00.000Z', id: 3 })
    ]

    it('sorts oldest first when ascending', () => {
      const result = sortArkMovements(movements, 'asc')
      expect(result.map((m) => m.id)).toStrictEqual([3, 1, 2])
    })

    it('sorts newest first when descending', () => {
      const result = sortArkMovements(movements, 'desc')
      expect(result.map((m) => m.id)).toStrictEqual([2, 1, 3])
    })

    it('does not mutate the input array', () => {
      sortArkMovements(movements, 'asc')
      expect(movements.map((m) => m.id)).toStrictEqual([1, 2, 3])
    })
  })

  describe('getArkMovementTxids', () => {
    const SAMPLE_TXID =
      '83f01d4bf021cc73973e4cd5c3696bbd4ab320eaacde380a95f1f1dfa5649bfc'
    const OTHER_TXID =
      'fec211dc829c15b7fb8c32eabe77d342fc8d1148bbd8f1f4155154bc8ddd3e10'

    it('reads chain_anchor outpoints from board metadata', () => {
      const movement = buildMovement({
        metadataJson: JSON.stringify({
          chain_anchor: `${SAMPLE_TXID}:0`,
          onchain_fee_sat: 772
        }),
        subsystemKind: 'board',
        subsystemName: 'bark.board'
      })
      expect(getArkMovementTxids(movement)).toStrictEqual([SAMPLE_TXID])
    })

    it('reads funding_txid from round metadata', () => {
      const movement = buildMovement({
        metadataJson: JSON.stringify({ funding_txid: OTHER_TXID }),
        subsystemKind: 'refresh',
        subsystemName: 'bark.round'
      })
      expect(getArkMovementTxids(movement)).toStrictEqual([OTHER_TXID])
    })

    it('reads the transactions of exited vtxos', () => {
      const movement = buildMovement({
        exitedVtxoIds: [`${SAMPLE_TXID}:0`]
      })
      expect(getArkMovementTxids(movement)).toStrictEqual([SAMPLE_TXID])
    })

    it('does not list off-chain vtxo transactions', () => {
      const movement = buildMovement({
        inputVtxoIds: [`${SAMPLE_TXID}:0`],
        outputVtxoIds: [`${OTHER_TXID}:1`]
      })
      expect(getArkMovementTxids(movement)).toStrictEqual([])
    })

    it('does not list the hash and preimage of a Lightning payment', () => {
      const movement = buildMovement({
        metadataJson: JSON.stringify({
          htlc_vtxos: [`${SAMPLE_TXID}:0`],
          payment_hash: SAMPLE_TXID,
          payment_preimage: OTHER_TXID
        }),
        subsystemKind: 'send',
        subsystemName: 'bark.lightning_send'
      })
      expect(getArkMovementTxids(movement)).toStrictEqual([])
    })

    it('returns an empty list when no on-chain txid is present', () => {
      const movement = buildMovement({ outputVtxoIds: ['vtxo-board'] })
      expect(getArkMovementTxids(movement)).toStrictEqual([])
    })
  })

  describe('isMutedArkMovement', () => {
    it('mutes failed movements', () => {
      const movement = buildMovement({ status: 'failed' })
      expect(isMutedArkMovement(movement)).toBe(true)
    })

    it('mutes canceled movements', () => {
      const movement = buildMovement({ status: 'canceled' })
      expect(isMutedArkMovement(movement)).toBe(true)
    })

    it('mutes stale exit start movements', () => {
      const movement = buildMovement({
        subsystemKind: 'start',
        subsystemName: 'bark.exit'
      })
      expect(isMutedArkMovement(movement)).toBe(true)
    })

    it('does not mute successful movements', () => {
      const movement = buildMovement({ status: 'successful' })
      expect(isMutedArkMovement(movement)).toBe(false)
    })

    it('does not mute pending movements', () => {
      const movement = buildMovement({ status: 'pending' })
      expect(isMutedArkMovement(movement)).toBe(false)
    })
  })

  describe('isStaleArkExitMovement', () => {
    it('flags exit start with no outputs and no exited vtxos', () => {
      const movement = buildMovement({
        subsystemKind: 'start',
        subsystemName: 'bark.exit'
      })
      expect(isStaleArkExitMovement(movement)).toBe(true)
    })

    it('does not flag exit start with output vtxos', () => {
      const movement = buildMovement({
        outputVtxoIds: ['vtxo1'],
        subsystemKind: 'start',
        subsystemName: 'bark.exit'
      })
      expect(isStaleArkExitMovement(movement)).toBe(false)
    })
  })

  describe('isLightningMovement', () => {
    it.each(['invoice', 'offer', 'lightning_address'])(
      'returns true for subsystemKind %s',
      (kind) => {
        const movement = buildMovement({ subsystemKind: kind })
        expect(isLightningMovement(movement)).toBe(true)
      }
    )

    it('returns false for non-lightning subsystem kinds', () => {
      const movement = buildMovement({ subsystemKind: 'arkoor' })
      expect(isLightningMovement(movement)).toBe(false)
    })
  })

  describe('getArkMovementAmountSats', () => {
    it('returns absolute effective balance when non-zero', () => {
      const movement = buildMovement({
        effectiveBalanceSats: -1234,
        intendedBalanceSats: -9999
      })
      expect(getArkMovementAmountSats(movement)).toBe(1234)
    })

    it('falls back to absolute intended balance when effective is zero', () => {
      const movement = buildMovement({
        effectiveBalanceSats: 0,
        intendedBalanceSats: -2500,
        status: 'failed'
      })
      expect(getArkMovementAmountSats(movement)).toBe(2500)
    })

    it('returns zero when both balances are zero', () => {
      const movement = buildMovement()
      expect(getArkMovementAmountSats(movement)).toBe(0)
    })
  })

  describe('parseArkCounterparty', () => {
    it('extracts value from JSON-wrapped counterparty', () => {
      expect(parseArkCounterparty('{"value":"alice@ln.example"}')).toBe(
        'alice@ln.example'
      )
    })

    it('returns the raw string when JSON has no value field', () => {
      expect(parseArkCounterparty('{"other":"x"}')).toBe('{"other":"x"}')
    })

    it('returns the raw string when not JSON', () => {
      expect(parseArkCounterparty('bc1qxyz')).toBe('bc1qxyz')
    })
  })

  describe('truncateArkCounterparty', () => {
    it('returns short values unchanged', () => {
      expect(truncateArkCounterparty('alice@ln')).toBe('alice@ln')
    })

    it('truncates long values with ellipsis', () => {
      const long = 'bc1qabcdefghijklmnopqrstuvwxyz1234567890'
      expect(truncateArkCounterparty(long, 4)).toBe('bc1q...7890')
    })
  })

  describe('getArkMovementCounterparty', () => {
    it('returns null for refresh movements', () => {
      const movement = buildMovement({
        sentToAddresses: ['addr'],
        subsystemName: 'bark.refresh'
      })
      expect(getArkMovementCounterparty(movement)).toBeNull()
    })

    it('returns first sent address for send movements', () => {
      const movement = buildMovement({
        effectiveBalanceSats: -1000,
        sentToAddresses: ['{"value":"alice@ln.example"}']
      })
      expect(getArkMovementCounterparty(movement)).toBe('alice@ln.example')
    })

    it('returns null for receive movements, which only list our own addresses', () => {
      const movement = buildMovement({
        effectiveBalanceSats: 1000,
        receivedOnAddresses: ['tark1ownaddress']
      })
      expect(getArkMovementCounterparty(movement)).toBeNull()
    })

    it('returns counterparty for failed sends via intended balance fallback', () => {
      const movement = buildMovement({
        intendedBalanceSats: -500,
        sentToAddresses: ['lnbc500...'],
        status: 'failed',
        subsystemKind: 'invoice',
        subsystemName: 'bark.lightning_send'
      })
      expect(getArkMovementCounterparty(movement)).toBe('lnbc500...')
    })
  })

  describe('getArkMovementLabelRef', () => {
    it('builds the ref from the movement id', () => {
      const movement = buildMovement({ id: 7 })
      expect(getArkMovementLabelRef(movement)).toBe('movement:7')
    })

    it('does not change when vtxo ids are populated later', () => {
      const pending = buildMovement({ id: 7, status: 'pending' })
      const settled = buildMovement({
        id: 7,
        inputVtxoIds: ['a:0'],
        outputVtxoIds: ['c:0']
      })
      expect(getArkMovementLabelRef(pending)).toBe(
        getArkMovementLabelRef(settled)
      )
    })
  })

  describe('formatArkInvoiceLabel', () => {
    const invoice =
      'lnbc500u1p3x9k2qpp5abcdef1234567890abcdef1234567890abcdef12345678'

    it('truncates normally when privacyMode is disabled', () => {
      expect(formatArkInvoiceLabel(invoice, 14, false)).toBe(
        truncateArkCounterparty(invoice, 14)
      )
      expect(formatArkInvoiceLabel(invoice, 14, false)).toContain('500u')
    })

    it('masks the amount-revealing prefix when privacyMode is enabled', () => {
      const masked = formatArkInvoiceLabel(invoice, 14, true)
      expect(masked).not.toContain('500u')
      expect(masked.startsWith('lnbc••••1')).toBe(true)
      expect(masked.endsWith(invoice.slice(-14))).toBe(true)
    })

    it('masks lightning:-prefixed invoices in privacyMode', () => {
      const prefixed = `lightning:${invoice}`
      const masked = formatArkInvoiceLabel(prefixed, 14, true)
      expect(masked).not.toContain('500u')
      expect(masked.startsWith('lightning:lnbc')).toBe(true)
    })

    it('masks amountless invoices in privacyMode without leaking prefix', () => {
      const amountless =
        'lnbc1p3x9k2qpp5abcdef1234567890abcdef1234567890abcdef12345678'
      const masked = formatArkInvoiceLabel(amountless, 14, true)
      expect(masked).toBe(`••••...${amountless.slice(-14)}`)
    })
  })
})

describe('getQueuedRefreshInputVtxoIds', () => {
  it('returns the inputs of refreshes still waiting for their round', () => {
    const movements = [
      buildMovement({
        inputVtxoIds: ['queued'],
        status: 'pending',
        subsystemName: 'bark.refresh'
      }),
      buildMovement({
        inputVtxoIds: ['done'],
        status: 'successful',
        subsystemName: 'bark.refresh'
      }),
      buildMovement({
        inputVtxoIds: ['sending'],
        status: 'pending',
        subsystemName: 'bark.send'
      })
    ]
    expect(getQueuedRefreshInputVtxoIds(movements)).toStrictEqual(['queued'])
  })
})

function buildEvent(
  overrides: Partial<ArkMovementEvent> = {}
): ArkMovementEvent {
  return {
    accountId: 'ark-1',
    effectiveBalanceSats: 5000,
    movementId: 1,
    status: 'pending',
    subsystemKind: 'receive',
    subsystemName: 'bark.lightning_receive',
    type: 'created',
    ...overrides
  }
}

describe('shouldAnnounceArkReceive', () => {
  const BOARD = { subsystemKind: 'board', subsystemName: 'bark.board' }

  it('announces an incoming movement when it is created', () => {
    expect(shouldAnnounceArkReceive(buildEvent())).toBe(true)
    expect(shouldAnnounceArkReceive(buildEvent({ type: 'updated' }))).toBe(
      false
    )
  })

  it('skips outgoing and zero-amount movements', () => {
    expect(
      shouldAnnounceArkReceive(buildEvent({ effectiveBalanceSats: -5000 }))
    ).toBe(false)
    expect(
      shouldAnnounceArkReceive(buildEvent({ effectiveBalanceSats: 0 }))
    ).toBe(false)
  })

  it('announces a board only once it succeeds', () => {
    expect(shouldAnnounceArkReceive(buildEvent(BOARD))).toBe(false)
    expect(
      shouldAnnounceArkReceive(buildEvent({ ...BOARD, type: 'updated' }))
    ).toBe(false)
    expect(
      shouldAnnounceArkReceive(
        buildEvent({ ...BOARD, status: 'successful', type: 'updated' })
      )
    ).toBe(true)
  })

  it('announces a board first reported as already successful', () => {
    expect(
      shouldAnnounceArkReceive(buildEvent({ ...BOARD, status: 'successful' }))
    ).toBe(true)
  })
})

describe('formatArkMovementMetadata', () => {
  it('returns nothing for missing or empty metadata', () => {
    expect(formatArkMovementMetadata('')).toBeNull()
    expect(formatArkMovementMetadata('{}')).toBeNull()
  })

  it('indents the metadata', () => {
    expect(formatArkMovementMetadata('{"offboard_txid":"ab"}')).toBe(
      '{\n  "offboard_txid": "ab"\n}'
    )
  })

  it('keeps text that is not JSON', () => {
    expect(formatArkMovementMetadata('not json')).toBe('not json')
  })
})
