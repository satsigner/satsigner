import NfcManager from 'react-native-nfc-manager'
import type { NfcTech, RegisterTagEventOpts } from 'react-native-nfc-manager'

import { NfcCancelledError } from '@/utils/nfcError'

type TechnologyRequest = { settled: boolean }

const session: {
  request: TechnologyRequest | null
  teardown: Promise<unknown>
} = { request: null, teardown: Promise.resolve() }

// nfc-manager on Android drops its tag listener about a second after a cancel
// returns, so a request made inside that second never hears a tag. Every new
// request waits for the last cancel to finish, and a cancel issued while it
// waits ends it, as it would have ended a registered request.
export async function requestNfcTechnology(
  tech: NfcTech | NfcTech[],
  options?: RegisterTagEventOpts
): Promise<NfcTech | null> {
  const { teardown } = session
  await teardown
  if (session.teardown !== teardown) {
    throw new NfcCancelledError()
  }
  const request: TechnologyRequest = { settled: false }
  session.request = request
  try {
    return await NfcManager.requestTechnology(tech, options)
  } finally {
    request.settled = true
    if (session.request === request) {
      session.request = null
    }
  }
}

async function cancelAndSweep(request: TechnologyRequest | null) {
  await NfcManager.cancelTechnologyRequest()
  // A cancel sent while nfc-manager is still registering a request finds
  // nothing to cancel, and the request lands right after it.
  if (request && !request.settled) {
    await NfcManager.cancelTechnologyRequest()
  }
}

export function cancelNfcTechnologyRequest(): Promise<void> {
  const teardown = cancelAndSweep(session.request)
  session.teardown = Promise.allSettled([teardown])
  return teardown
}
