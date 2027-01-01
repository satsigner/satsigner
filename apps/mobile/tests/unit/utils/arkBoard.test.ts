import {
  formatArkBoardConfirmationsTime,
  formatArkBoardEta,
  formatPendingBoardMessage,
  getArkAutoBoardStatus,
  getArkBoardEta,
  getArkMinBoardAmount,
  validateBoardAmount
} from '@/utils/arkBoard'

describe('validateBoardAmount', () => {
  it('accepts an amount within balance and above the minimum', () => {
    const result = validateBoardAmount({
      amountSats: 50_000,
      availableSats: 100_000,
      minBoardAmountSats: 10_000
    })
    expect(result).toStrictEqual({ valid: true })
  })

  it('accepts an amount equal to the available balance', () => {
    const result = validateBoardAmount({
      amountSats: 100_000,
      availableSats: 100_000,
      minBoardAmountSats: 10_000
    })
    expect(result).toStrictEqual({ valid: true })
  })

  it('accepts an amount equal to the minimum', () => {
    const result = validateBoardAmount({
      amountSats: 10_000,
      availableSats: 100_000,
      minBoardAmountSats: 10_000
    })
    expect(result).toStrictEqual({ valid: true })
  })

  it('rejects a zero amount', () => {
    const result = validateBoardAmount({
      amountSats: 0,
      availableSats: 100_000,
      minBoardAmountSats: 10_000
    })
    expect(result).toStrictEqual({ reason: 'invalidAmount', valid: false })
  })

  it('rejects a negative amount', () => {
    const result = validateBoardAmount({
      amountSats: -1,
      availableSats: 100_000,
      minBoardAmountSats: 10_000
    })
    expect(result).toStrictEqual({ reason: 'invalidAmount', valid: false })
  })

  it('rejects a fractional amount', () => {
    const result = validateBoardAmount({
      amountSats: 10_000.5,
      availableSats: 100_000,
      minBoardAmountSats: 10_000
    })
    expect(result).toStrictEqual({ reason: 'invalidAmount', valid: false })
  })

  it('rejects an amount below the minimum', () => {
    const result = validateBoardAmount({
      amountSats: 9999,
      availableSats: 100_000,
      minBoardAmountSats: 10_000
    })
    expect(result).toStrictEqual({ reason: 'belowMinimum', valid: false })
  })

  it('rejects an amount above the available balance', () => {
    const result = validateBoardAmount({
      amountSats: 100_001,
      availableSats: 100_000,
      minBoardAmountSats: 10_000
    })
    expect(result).toStrictEqual({ reason: 'insufficientFunds', valid: false })
  })

  it('skips the minimum check when the server minimum is unknown', () => {
    const result = validateBoardAmount({
      amountSats: 1,
      availableSats: 100_000
    })
    expect(result).toStrictEqual({ valid: true })
  })
})

describe('getArkMinBoardAmount', () => {
  it('returns undefined when the server minimum is unknown', () => {
    expect(getArkMinBoardAmount(undefined)).toBeUndefined()
  })

  it('floors the minimum at the dust limit', () => {
    expect(getArkMinBoardAmount(100)).toBe(546)
  })

  it('returns the server minimum when above the dust limit', () => {
    expect(getArkMinBoardAmount(10_000)).toBe(10_000)
  })
})

describe('getArkAutoBoardStatus', () => {
  const baseState = {
    boardFailed: false,
    confirmedSats: 0,
    isBoarding: false,
    minBoardAmountSats: 10_000,
    pendingSats: 0
  }

  it('reports failed when the board mutation errored', () => {
    const status = getArkAutoBoardStatus({
      ...baseState,
      boardFailed: true,
      confirmedSats: 20_000
    })
    expect(status).toBe('failed')
  })

  it('reports boarding while the board mutation is pending', () => {
    const status = getArkAutoBoardStatus({
      ...baseState,
      confirmedSats: 20_000,
      isBoarding: true
    })
    expect(status).toBe('boarding')
  })

  it('reports loading while the server minimum is unknown', () => {
    const status = getArkAutoBoardStatus({
      ...baseState,
      confirmedSats: 20_000,
      minBoardAmountSats: undefined
    })
    expect(status).toBe('loading')
  })

  it('reports readyToBoard when the confirmed balance reaches the minimum', () => {
    const status = getArkAutoBoardStatus({
      ...baseState,
      confirmedSats: 10_000
    })
    expect(status).toBe('readyToBoard')
  })

  it('applies the dust limit floor to a low server minimum', () => {
    const status = getArkAutoBoardStatus({
      ...baseState,
      confirmedSats: 500,
      minBoardAmountSats: 100
    })
    expect(status).toBe('belowMinimum')
  })

  it('reports waitingConfirmation when funds are pending', () => {
    const status = getArkAutoBoardStatus({
      ...baseState,
      pendingSats: 20_000
    })
    expect(status).toBe('waitingConfirmation')
  })

  it('reports belowMinimum when confirmed funds are under the minimum', () => {
    const status = getArkAutoBoardStatus({
      ...baseState,
      confirmedSats: 9999
    })
    expect(status).toBe('belowMinimum')
  })

  it('reports waitingForFunds when there is no balance', () => {
    const status = getArkAutoBoardStatus(baseState)
    expect(status).toBe('waitingForFunds')
  })
})

describe('formatPendingBoardMessage', () => {
  it('keeps the pending status when the server has no confirmation estimate', () => {
    expect(formatPendingBoardMessage(undefined)).toBe(
      'Pending sats are not yet included in your Ark balance.'
    )
  })

  it('states the requirement from broadcast rather than a countdown', () => {
    expect(formatPendingBoardMessage(formatArkBoardConfirmationsTime(6))).toBe(
      'Sats enter your Ark balance after 6 confirmations (~1h) from broadcast.'
    )
  })
})

describe('getArkBoardEta', () => {
  it('returns undefined for zero, negative, or non-finite confirmations', () => {
    expect(getArkBoardEta(0)).toBeUndefined()
    expect(getArkBoardEta(-2)).toBeUndefined()
    expect(getArkBoardEta(Number.NaN)).toBeUndefined()
  })

  it('returns minutes below one hour', () => {
    expect(getArkBoardEta(1)).toStrictEqual({ count: 10, unit: 'minutes' })
    expect(getArkBoardEta(2)).toStrictEqual({ count: 20, unit: 'minutes' })
    expect(getArkBoardEta(5)).toStrictEqual({ count: 50, unit: 'minutes' })
  })

  it('returns whole hours when confirmations align on the hour', () => {
    expect(getArkBoardEta(6)).toStrictEqual({ count: 1, unit: 'hours' })
    expect(getArkBoardEta(12)).toStrictEqual({ count: 2, unit: 'hours' })
  })

  it('returns hours and minutes for mixed durations under a day', () => {
    expect(getArkBoardEta(9)).toStrictEqual({
      hours: 1,
      minutes: 30,
      unit: 'hoursMinutes'
    })
  })

  it('returns days at or above 144 blocks', () => {
    expect(getArkBoardEta(144)).toStrictEqual({ count: 1, unit: 'days' })
    expect(getArkBoardEta(288)).toStrictEqual({ count: 2, unit: 'days' })
  })
})

describe('formatArkBoardEta and formatArkBoardConfirmationsTime', () => {
  it('formats minutes, hours, mixed hours+minutes, and days', () => {
    expect(formatArkBoardEta(2)).toBe('~20 min')
    expect(formatArkBoardEta(6)).toBe('~1h')
    expect(formatArkBoardEta(9)).toBe('~1h 30m')
    expect(formatArkBoardEta(144)).toBe('~1d')
    expect(formatArkBoardEta(0)).toBeUndefined()
  })

  it('formats singular and plural confirmation labels with ETA', () => {
    expect(formatArkBoardConfirmationsTime(1)).toBe('1 confirmation (~10 min)')
    expect(formatArkBoardConfirmationsTime(6)).toBe('6 confirmations (~1h)')
    expect(formatArkBoardConfirmationsTime(12)).toBe('12 confirmations (~2h)')
    expect(formatArkBoardConfirmationsTime(undefined)).toBeUndefined()
    expect(formatArkBoardConfirmationsTime(0)).toBeUndefined()
  })
})
