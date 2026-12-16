import NfcManager from 'react-native-nfc-manager'
import type { NfcTech, RegisterTagEventOpts } from 'react-native-nfc-manager'

import {
  NFC_CANCEL_SWEEP_ATTEMPTS,
  NFC_CANCEL_SWEEP_INTERVAL_MS
} from '@/constants/nfc'
import { NfcCancelledError } from '@/utils/nfcError'
import { sleep } from '@/utils/time'

type TechnologyRequest = {
  settled: boolean
  done: Promise<void>
  settle: () => void
}

function createTechnologyRequest(): TechnologyRequest {
  const request: TechnologyRequest = {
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
  request: TechnologyRequest | null
  teardown: Promise<void>
} = { request: null, teardown: Promise.resolve() }

// nfc-manager on Android drops its tag listener about a second after a cancel
// returns, so a request made inside that second never hears a tag. Every new
// request waits for every earlier cancel to finish, and a cancel issued while
// it waits ends it, as it would have ended a registered request.
export async function requestNfcTechnology(
  tech: NfcTech | NfcTech[],
  options?: RegisterTagEventOpts
): Promise<NfcTech | null> {
  const { teardown } = session
  await teardown
  if (session.teardown !== teardown) {
    throw new NfcCancelledError()
  }
  const request = createTechnologyRequest()
  session.request = request
  try {
    return await NfcManager.requestTechnology(tech, options)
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

async function settleTeardowns(
  previous: Promise<void>,
  next: Promise<void>
): Promise<void> {
  await Promise.allSettled([previous, next])
}

export function cancelNfcTechnologyRequest(): Promise<void> {
  const teardown = cancelAndSweep(session.request)
  session.teardown = settleTeardowns(session.teardown, teardown)
  return teardown
}
