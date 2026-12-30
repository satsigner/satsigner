import {
  isAlreadyHasProposalError,
  isMailboxExpiredError,
  isMissingPaymentError,
  isTerminalFinalizeError,
  withReceiverRefusalReason
} from '@/utils/payjoinErrors'

describe('isAlreadyHasProposalError', () => {
  it('matches extract and processResponse proposal-already-present errors', () => {
    expect(
      isAlreadyHasProposalError(
        'receiver already has a proposal; finalize instead of polling'
      )
    ).toBe(true)
    expect(
      isAlreadyHasProposalError('receiver already has unchecked proposal')
    ).toBe(true)
  })

  it('ignores unrelated poll errors', () => {
    expect(isAlreadyHasProposalError('original psbt missing')).toBe(false)
    expect(isAlreadyHasProposalError('iterator method is not callable')).toBe(
      false
    )
  })
})

describe('isMailboxExpiredError', () => {
  it('matches PDK CreateRequestError(Expired(Time(...)))', () => {
    expect(
      isMailboxExpiredError(
        'ReceiverCreateRequestError: ReceiverCreateRequestError(CreateRequestError(Expired(Time(Time(1789471451)))))'
      )
    ).toBe(true)
  })

  it('matches the older session-expired wording', () => {
    expect(isMailboxExpiredError('Session expired')).toBe(true)
    expect(isMailboxExpiredError('Protocol error: mailbox expired')).toBe(true)
  })

  it('ignores unrelated poll errors', () => {
    expect(isMailboxExpiredError('iterator method is not callable')).toBe(false)
    expect(isMailboxExpiredError('receiver session not found')).toBe(false)
  })
})

describe('isMissingPaymentError', () => {
  it('matches only a proposal that does not pay the receiver', () => {
    expect(isMissingPaymentError('Protocol error: Missing payment.')).toBe(true)
    expect(isMissingPaymentError('server rejected board')).toBe(false)
  })
})

describe('isTerminalFinalizeError', () => {
  it('treats seen-input and persisted storage rejections as terminal', () => {
    expect(isTerminalFinalizeError('ReceiverPersistedError.Storage')).toBe(true)
    expect(
      isTerminalFinalizeError('ReceiverPersistedError: Storage(InputSeen)')
    ).toBe(true)
    expect(isTerminalFinalizeError('Input was already seen before')).toBe(true)
    expect(isTerminalFinalizeError('missing receive script')).toBe(true)
  })

  it('keeps transient errors retryable', () => {
    expect(isTerminalFinalizeError('network timeout')).toBe(false)
    expect(isTerminalFinalizeError('HTTP 503 Service Unavailable')).toBe(false)
  })
})

describe('withReceiverRefusalReason', () => {
  function refusal(reason: string) {
    return Object.assign(new Error('ReceiverPersistedError.Storage'), {
      inner: [{ toString: () => reason }]
    })
  }

  it('adds the reason the bindings keep apart from the message', () => {
    const { message } = withReceiverRefusalReason(
      refusal('Protocol error: Missing payment.')
    )

    expect(message).toBe(
      'ReceiverPersistedError.Storage: Protocol error: Missing payment.'
    )
    expect(isMissingPaymentError(message)).toBe(true)
    expect(isTerminalFinalizeError(message)).toBe(true)
  })

  it.each([
    new Error('network timeout'),
    new Error('ReceiverPersistedError.Storage'),
    Object.assign(new Error('SenderPersistedError.Storage'), { inner: ['x'] })
  ])('returns $message as it is', (error) => {
    expect(withReceiverRefusalReason(error)).toBe(error)
  })
})
