import { __resetPayjoinMock } from 'react-native-payjoin'

import { createReceivePayjoinSession } from '@/api/payjoin'
import {
  ARK_BOARD_COSIGN_SESSION_EXPIRED,
  ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
  ARK_BOARD_PAYJOIN_NATIVE_MISSING,
  ARK_LEGACY_BOARD_FUNDING_MISMATCH
} from '@/constants/ark'
import { PAYJOIN_BOARD_COSIGN_FAILED_ERROR } from '@/constants/payjoin'
import {
  displayBoardPayjoinError,
  hasLiveBoardPayjoin,
  resolveBoardPayjoinFailure
} from '@/hooks/useArkBoardPayjoin'
import { t } from '@/locales'
import {
  getPayjoinDeps,
  usePayjoinSessionsStore
} from '@/store/payjoinSessions'

const FUNDING_ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'

function createSession(accountId: string, withBoard: boolean) {
  return createReceivePayjoinSession({
    accountId,
    address: FUNDING_ADDRESS,
    board: withBoard
      ? {
          expiryHeight: 900_000,
          serverId: 'second',
          session: {
            ephemeralServerPubkey: `03${'22'.repeat(32)}`,
            expiresAt: Date.now() + ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
            serverPubNonce: '33'.repeat(66)
          },
          userPubkey: `02${'11'.repeat(32)}`
        }
      : undefined,
    deps: getPayjoinDeps(),
    network: 'signet'
  })
}

describe('resolveBoardPayjoinFailure', () => {
  it('shows a QR started after its cosign session closed as expired', () => {
    expect(
      resolveBoardPayjoinFailure({
        fundingError: undefined,
        session: null,
        startError: ARK_BOARD_COSIGN_SESSION_EXPIRED
      })
    ).toStrictEqual({ error: undefined, expired: true })
  })

  it('shows why a QR could not start', () => {
    expect(
      resolveBoardPayjoinFailure({
        fundingError: undefined,
        session: null,
        startError: 'all relays failed'
      })
    ).toStrictEqual({ error: 'all relays failed', expired: false })
  })

  it('shows why New QR failed instead of the expired QR', () => {
    expect(
      resolveBoardPayjoinFailure({
        fundingError: 'server unreachable',
        session: { error: undefined, status: 'expired' },
        startError: undefined
      })
    ).toStrictEqual({ error: 'server unreachable', expired: false })
  })

  it('keeps an expired QR expired', () => {
    expect(
      resolveBoardPayjoinFailure({
        fundingError: undefined,
        session: { error: undefined, status: 'expired' },
        startError: undefined
      })
    ).toStrictEqual({ error: undefined, expired: true })
  })
})

describe('hasLiveBoardPayjoin', () => {
  beforeEach(() => {
    __resetPayjoinMock()
    usePayjoinSessionsStore.getState().clearAll()
  })

  it('is true while a board QR of the account is still live', async () => {
    await createSession('ark1', true)
    expect(hasLiveBoardPayjoin('ark1')).toBe(true)
  })

  it('is false once that QR has expired', async () => {
    const session = await createSession('ark1', true)
    usePayjoinSessionsStore
      .getState()
      .upsertSession({ ...session, status: 'expired' })
    expect(hasLiveBoardPayjoin('ark1')).toBe(false)
  })

  it('is false for another account, a plain receive or no account', async () => {
    await createSession('ark1', true)
    await createSession('btc1', false)
    expect(hasLiveBoardPayjoin('ark2')).toBe(false)
    expect(hasLiveBoardPayjoin('btc1')).toBe(false)
    expect(hasLiveBoardPayjoin(undefined)).toBe(false)
  })
})

describe('displayBoardPayjoinError', () => {
  it('returns undefined when there is no error', () => {
    expect(displayBoardPayjoinError(undefined)).toBeUndefined()
  })

  it('translates the bare missing native board methods error', () => {
    expect(displayBoardPayjoinError(ARK_BOARD_PAYJOIN_NATIVE_MISSING)).toBe(
      t('ark.board.error.payjoinNative')
    )
  })

  it('translates missing native board methods wrapped by board cosign failure', () => {
    expect(
      displayBoardPayjoinError(
        `${PAYJOIN_BOARD_COSIGN_FAILED_ERROR}: ${ARK_BOARD_PAYJOIN_NATIVE_MISSING}`
      )
    ).toBe(t('ark.board.error.payjoinNative'))
  })

  it('translates the bare legacy funding mismatch error', () => {
    expect(displayBoardPayjoinError(ARK_LEGACY_BOARD_FUNDING_MISMATCH)).toBe(
      t('ark.board.cosign.error.legacyFundingMismatch')
    )
  })

  it('translates legacy funding mismatch wrapped by board cosign failure', () => {
    expect(
      displayBoardPayjoinError(
        `${PAYJOIN_BOARD_COSIGN_FAILED_ERROR}: ${ARK_LEGACY_BOARD_FUNDING_MISMATCH}`
      )
    ).toBe(t('ark.board.cosign.error.legacyFundingMismatch'))
  })

  it('passes through unknown errors unchanged', () => {
    expect(
      displayBoardPayjoinError('board cosign failed: server rejected board')
    ).toBe('board cosign failed: server rejected board')
  })
})
