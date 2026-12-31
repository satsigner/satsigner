import { useRef, useState } from 'react'

import { allowBrantaLookup, lookupBrantaPayee } from '@/api/branta'
import type {
  BrantaDestination,
  BrantaLookupResult,
  BrantaMatch
} from '@/types/models/Branta'
import { bindBrantaResult, NO_BRANTA_RESULT } from '@/utils/brantaBinding'
import { brantaLookupMayReachNetwork } from '@/utils/brantaLookupScope'

import { useBrantaLookupConsent } from './useBrantaLookupConsent'

/** `paying` is the destination the screen would send to right now. */
function useBrantaPayeeLookup(paying: BrantaDestination | null) {
  const { confirmAutomaticBrantaLookup, confirmRequestedBrantaLookup, mode } =
    useBrantaLookupConsent()
  const [result, setResult] = useState(NO_BRANTA_RESULT)
  const request = useRef(0)
  const pending = useRef<Promise<BrantaLookupResult>>(
    Promise.resolve(NO_BRANTA_RESULT)
  )
  const latest = useRef<string | null>(null)

  async function resolveLookup(input: string, id: number) {
    const next = await lookupBrantaPayee(input)
    if (request.current !== id) {
      return NO_BRANTA_RESULT
    }
    setResult(next)
    return next
  }

  function remember(input: string) {
    const trimmed = input.trim()
    latest.current = trimmed || null
  }

  async function lookup(input: string) {
    remember(input)
    const id = request.current + 1
    request.current = id
    setResult(NO_BRANTA_RESULT)
    if (!brantaLookupMayReachNetwork(input)) {
      pending.current = Promise.resolve(NO_BRANTA_RESULT)
      return NO_BRANTA_RESULT
    }
    const allowed = await confirmAutomaticBrantaLookup()
    if (!allowed || request.current !== id) {
      pending.current = Promise.resolve(NO_BRANTA_RESULT)
      return NO_BRANTA_RESULT
    }
    allowBrantaLookup()
    const promise = resolveLookup(input, id)
    pending.current = promise
    return promise
  }

  async function verifyLatest(fallback = '') {
    const current = latest.current ?? fallback.trim()
    if (!current) {
      return NO_BRANTA_RESULT
    }
    const id = request.current + 1
    request.current = id
    setResult(NO_BRANTA_RESULT)
    const allowed = await confirmRequestedBrantaLookup()
    if (!allowed || request.current !== id) {
      pending.current = Promise.resolve(NO_BRANTA_RESULT)
      return NO_BRANTA_RESULT
    }
    allowBrantaLookup()
    const promise = resolveLookup(current, id)
    pending.current = promise
    return promise
  }

  function adopt(match: BrantaMatch | null) {
    const next = { match, notice: null }
    request.current += 1
    latest.current = null
    pending.current = Promise.resolve(next)
    setResult(next)
  }

  function settled() {
    return pending.current
  }

  /** For the send handler: checks the exact destination it is about to pay. */
  function isMismatch(destination: BrantaDestination | null) {
    return bindBrantaResult(result, destination).notice === 'mismatch'
  }

  const { notice, payee } = bindBrantaResult(result, paying)

  return {
    adopt,
    isMismatch,
    lookup,
    mode,
    notice,
    payee,
    settled,
    verifyLatest
  }
}

export { useBrantaPayeeLookup }
