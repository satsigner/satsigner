import NfcManager from 'react-native-nfc-manager'
import type { NfcTech, RegisterTagEventOpts } from 'react-native-nfc-manager'

import {
  NFC_CANCEL_SWEEP_ATTEMPTS,
  NFC_CANCEL_SWEEP_INTERVAL_MS
} from '@/constants/nfc'
import { NfcCancelledError } from '@/utils/nfcError'
import { sleep } from '@/utils/time'

type TechnologyRequest = {
  cancelled: boolean
  settled: boolean
  done: Promise<void>
  settle: () => void
}

function createTechnologyRequest(): TechnologyRequest {
  const request: TechnologyRequest = {
    cancelled: false,
    done: Promise.resolve(),
    settle: () => undefined,
    settled: false
  }
  request.done = new Promise((resolve) => {
    request.settle = () => {
      request.settled = true
      resolve()
    }
  })
  return request
}

const session: {
  cancels: number
  request: TechnologyRequest | null
  teardown: Promise<void>
} = { cancels: 0, request: null, teardown: Promise.resolve() }

async function settleTeardowns(previous: Promise<void>, next: Promise<void>) {
  await Promise.allSettled([previous, next])
}

function addTeardown(teardown: Promise<void>) {
  session.teardown = settleTeardowns(session.teardown, teardown)
}

async function waitForTeardowns(): Promise<void> {
  const { teardown } = session
  await teardown
  if (session.teardown !== teardown) {
    await waitForTeardowns()
  }
}

// nfc-manager on Android drops its tag listener about a second after a cancel
// returns, so a request made inside that second never hears a tag. Every new
// request waits for every earlier teardown to finish, and a cancel issued while
// it waits ends it, as it would have ended a registered request.
export async function requestNfcTechnology(
  tech: NfcTech | NfcTech[],
  options?: RegisterTagEventOpts
): Promise<NfcTech | null> {
  const { cancels } = session
  await waitForTeardowns()
  if (session.cancels !== cancels) {
    throw new NfcCancelledError()
  }
  const request = createTechnologyRequest()
  session.request = request
  try {
    const matchedTech = await NfcManager.requestTechnology(tech, options)
    // A tag can reach a request before the cancel aimed at it lands.
    if (request.cancelled) {
      void releaseNfcTechnology()
      throw new NfcCancelledError()
    }
    return matchedTech
  } finally {
    request.settle()
    if (session.request === request) {
      session.request = null
    }
  }
}

// nfc-manager registers a request in three native calls. A cancel that lands
// before the last one finds nothing to cancel, and the request then waits for
// a tag that the cancel's late listener teardown stops it from ever hearing.
async function sweepRequest(
  request: TechnologyRequest,
  attemptsLeft: number
): Promise<void> {
  if (request.settled || attemptsLeft === 0) {
    return
  }
  await Promise.race([request.done, sleep(NFC_CANCEL_SWEEP_INTERVAL_MS)])
  if (request.settled) {
    return
  }
  await NfcManager.cancelTechnologyRequest()
  return sweepRequest(request, attemptsLeft - 1)
}

async function cancelAndSweep(request: TechnologyRequest | null) {
  await NfcManager.cancelTechnologyRequest()
  if (request) {
    await sweepRequest(request, NFC_CANCEL_SWEEP_ATTEMPTS)
  }
}

export function cancelNfcTechnologyRequest(): Promise<void> {
  session.cancels += 1
  const { request } = session
  if (request) {
    request.cancelled = true
  }
  const teardown = cancelAndSweep(request)
  addTeardown(teardown)
  return teardown
}

// Closes the caller's own finished session. Unlike a cancel, it does not end
// requests that are waiting; they wait for it to finish instead.
export function releaseNfcTechnology(): Promise<void> {
  const teardown = NfcManager.cancelTechnologyRequest()
  addTeardown(teardown)
  return teardown
}
